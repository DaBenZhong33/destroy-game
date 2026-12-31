import R from '@dimforge/rapier3d-compat'
import {Quaternion,Vector3} from 'three'
import {materialRule,damageParts,glassDepth} from './detached.mjs'
import {inspectRebar} from './rebar.mjs'
import {dropMetal} from './metal.mjs'
import {regions} from './energy.mjs'
import {materials} from '../../src/game/engine/materials.ts'
import {assertPitch} from './pitch.mjs'

function hull(group,p,axis){
  const coords=[]
  if(axis){
    for(const c of group)for(const dx of [-.49,.49])for(const dy of [-.49,.49])for(const dz of [-.49,.49]){
      coords.push((c.x+.5+dx*(axis==='x'?glassDepth:1))*p,(c.y+.5+dy)*p,(c.z+.5+dz*(axis==='z'?glassDepth:1))*p)
    }
    return R.ColliderDesc.convexHull(new Float32Array(coords)).setMass(group.length*p**3)
  }
  for(const c of group)coords.push((c.x+.5)*p,(c.y+.5)*p,(c.z+.5)*p)
  // Give flat panels thickness without filling every voxel with a collider.
  for(let i=0;i<3;i++)for(const d of [-1,1]){
    const pt=coords.slice(0,3)
    pt[i]+=d*p*.48
    coords.push(...pt)
  }
  return R.ColliderDesc.convexHull(new Float32Array(coords))
    .setMass(group.length*p**3).setFriction(.55)
}

export function voxelShape(group,p,axis){
  const coords=new Int32Array(group.length*3)
  let i=0
  for(const c of group){
    coords[i++]=c.x
    coords[i++]=c.y
    coords[i++]=c.z
  }
  const size={x:p,y:p,z:p}
  if(!axis)return R.ColliderDesc.voxels(coords,size)
  // 薄玻璃同轴同层。仅缩小法向厚度，补回格心偏移，保留原来的逐格质量。
  size[axis]=p*glassDepth
  const shift=(group[0][axis]+.5)*p*(1-glassDepth)
  return R.ColliderDesc.voxels(coords,size)
    .setTranslation(axis==='x'?shift:0,0,axis==='z'?shift:0).setMass(group.length*p**3)
}

function velocityAt(piece,point,v){
  return v.subVectors(point,piece.center).crossVectors(piece.spin,v).add(piece.velocity)
}

// 格心到局部质心的最远距离，再留一格覆盖体素角点及薄板凸包。
function radius(piece,p){
  const center=piece.body.localCom()
  let r2=0
  for(const c of piece.track.cells){
    const dx=(c.x+.5)*p-center.x,dy=(c.y+.5)*p-center.y,dz=(c.z+.5)*p-center.z
    r2=Math.max(r2,dx*dx+dy*dy+dz*dz)
  }
  return Math.sqrt(r2)+p
}

function recordImpact(contacts,piece,other,points){
  let speed=0
  for(const point of points)speed=Math.max(speed,point.speed)
  if(speed>(contacts.get(piece)?.speed??0))contacts.set(piece,{other,speed,points})
}

const ready=R.init()
export async function drop(cells,p,opts,observe){
  assertPitch(p)
  await ready
  // 堆叠碎块的穿地检查失败时，用更小的物理步长重新求解一次。
  return simulateDrop(cells,p,opts,false,observe)??simulateDrop(cells,p,opts,true,observe)
}

function simulateDrop(cells,p,opts,retry,observe){
  const meter=observe&&{steps:0,events:0,pairs:0}
  const world=new R.World({x:0,y:-9.81,z:0})
  const events=new R.EventQueue(true)
  const hz=240
  const large=cells.length*p**3>=28
  let hasCore=false
  const mutual=opts.damage&&opts.mutual!==false
  let maxStride=retry?2:4
  world.timestep=1/hz
  const half=120
  const ground=world.createCollider(R.ColliderDesc.cuboid(half,.5,half).setTranslation(0,-.5,0)
    .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS))
  const live=new Map(),tracks=[]
  let impact=null
  const duration=Math.ceil((Math.sqrt(2*opts.height/9.81)+(observe?.seconds??4))*60)
  const offset=opts.height-cells.reduce((v,c)=>Math.min(v,c.y),Infinity)*p

  const breaks=[],bondDamage=[]
  const first=new Vector3(),second=new Vector3()
  function candidate(piece,other,tick){
    if(tick<piece.eligible||piece.track.cells.length<2)return false
    // 以本方步前质心为参考，接触点的相对速度至多再增加角速差乘扫过半径。
    const speed=velocityAt(other,piece.center,first).sub(piece.velocity).length()
    const threshold=piece.rule.threshold*Math.sqrt((piece.mass+other.mass)/other.mass)
    if(speed>=threshold)return true
    piece.radius??=radius(piece,p)
    piece.sweep??=piece.radius+piece.body.worldCom(first).distanceTo(piece.center)
    return (speed+second.subVectors(piece.spin,other.spin).length()*piece.sweep)*1.00001>=threshold
  }
  function sampleImpact(piece,other,local,normal,sign,points){
    piece.rotation??=piece.body.rotation()
    piece.translation??=piece.body.translation()
    const point=new Vector3().copy(local)
    if(piece.offset)point.add(piece.offset)
    point.applyQuaternion(piece.rotation).add(piece.translation)
    const relative=velocityAt(piece,point,first).sub(velocityAt(other,point,second))
    point.speed=sign*relative.dot(normal)*Math.sqrt(other.mass/(piece.mass+other.mass))
    if(point.speed>piece.rule.threshold)points.push(point)
  }

  function spawn(group,tick,parent,incoming,priorRule){
    const desc=R.RigidBodyDesc.dynamic().setTranslation(0,offset,0)
    if(parent){
      const a=parent.translation()
      desc.setTranslation(a.x,a.y,a.z).setRotation(parent.rotation())
    }
    const body=world.createRigidBody(desc)
    const rule=materialRule(group,opts,priorRule)
    // 主体尚在时，凸包会填满凹口甚至包住相邻碎块。整组沿用原体素形状。
    const approximate=!hasCore&&(rule.axis||parent&&group.length*p**3<28&&rule.kind!=='brick')
    const shape=approximate?hull(group,p,rule.axis):voxelShape(group,p,rule.axis)
    if(rule.kind==='brick')shape.setDensity(materials.brick.density)
    // 单格和仅撞地组同样订阅，保持 Rapier 力事件顺序，排除无效查询放在回调内。
    const col=world.createCollider(shape.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS),body)
    if(parent){
      // Re-solve the first ground impact on the pieces instead of stopping the entire tower.
      body.setLinvel(incoming??parent.velocityAtPoint(body.worldCom()),true)
      body.setLinearDamping(.26)
      body.setAngularDamping(.48)
      body.enableCcd(true)
      body.setAngvel(parent.angvel(),true)
    }
    const offsetInBody=hasCore&&rule.axis?col.translationWrtParent():null
    // 细步长堆叠中，多层薄片接触仍易反复转动，只给它们所在的接触岛增加迭代。
    if(offsetInBody&&maxStride<4)body.setAdditionalSolverIterations(4)
    const track={cells:group,axis:rule.axis,step:Math.ceil(tick/4),frames:[]}
    tracks.push(track)
    live.set(col.handle,{body,col,track,rule,offset:offsetInBody,mass:body.mass(),eligible:parent?tick+rule.cooldown*hz:0})
  }

  try{
    if(opts.kind==='metal')return dropMetal(world,events,cells,p,opts,duration)
    spawn(cells,0)
    let stride=1
    for(let tick=0;tick<duration*4;tick+=stride){
      if(impact&&tick%4===0){
        // 整楼首撞后的高速接触仍按小步长求解，回放保持每秒 60 帧。
        stride=large&&tick/4-impact.step<6?1:maxStride
        world.timestep=stride/hz
      }
      for(const piece of live.values()){
        const {body,track}=piece
        if(tick%4===0){
          const t=body.translation(),q=body.rotation()
          track.frames.push([t.x,t.y,t.z,q.x,q.y,q.z,q.w])
        }
        if(impact&&(!opts.damage||opts.mutual===false&&(track.cells.length<2||tick<piece.eligible)))continue
        piece.velocity=body.linvel(piece.velocity)
        piece.spin=body.angvel(piece.spin)
        piece.center=body.worldCom(piece.center)
        piece.rotation=piece.translation=piece.sweep=undefined
      }
      if(meter)meter.steps++
      world.step(events)
      const contacts=new Map()
      events.drainContactForceEvents(e=>{
        if(meter)meter.events++
        if(e.totalForceMagnitude()<=0)return
        const a=live.get(e.collider1()),b=live.get(e.collider2())
        if(!a||!b){
          const target=a??b
          if(target&&(!impact||opts.damage&&target.track.cells.length>=2&&tick>=target.eligible)
              &&!contacts.has(target))contacts.set(target,{other:null,speed:0})
          return
        }
        if(!mutual)return
        const left=candidate(a,b,tick)?[]:null
        const right=candidate(b,a,tick)?[]:null
        if(!left&&!right)return
        if(meter)meter.pairs++
        // 两侧共用一次流形查询，仍分别取本侧的接触点、质量比和破坏阈值。
        world.contactPair(a.col,b.col,(m,flip)=>{
          const normal=m.normal()
          for(let j=0;j<m.numContacts();j++){
            if(left)sampleImpact(a,b,flip?m.localContactPoint2(j):m.localContactPoint1(j),normal,flip?-1:1,left)
            if(right)sampleImpact(b,a,flip?m.localContactPoint1(j):m.localContactPoint2(j),normal,flip?1:-1,right)
          }
        })
        if(left?.length)recordImpact(contacts,a,b,left)
        if(right?.length)recordImpact(contacts,b,a,right)
      })
      for(const [piece,event] of contacts){
        if(!piece||tick<piece.eligible)continue
        const {col,body,velocity,spin,center,track}=piece
        if(impact&&(!opts.damage||track.cells.length<2))continue
        // 地面接触点在固定盒内。先保留事件次序，确认没有更强互撞后再过滤。
        if(impact&&!event.other&&-velocity.y+Math.abs(spin.z)*(half+Math.abs(center.x))+
          Math.abs(spin.x)*(half+Math.abs(center.z))<piece.rule.threshold)continue
        const points=event.points??[]
        if(meter&&!event.other)meter.pairs++
        if(!event.other)world.contactPair(ground,col,(m,flip)=>{
          for(let j=0;j<m.numContacts();j++){
            const a=flip?m.localContactPoint2(j):m.localContactPoint1(j)
            const point=new Vector3().copy(a).add(ground.translation())
            // Ground normal is +Y. Use pre-solve velocity including rotation.
            point.speed=Math.max(0,-velocity.y-spin.z*(point.x-center.x)+spin.x*(point.z-center.z))
            points.push(point)
          }
        })
        if(!points.length)continue
        const selected=regions(points,center,opts.zones)
        impact??={speed:selected[0].speed,step:Math.ceil((tick+1)/4),zones:selected.length}
        if(!opts.damage||!selected.some(pt=>pt.speed>piece.rule.threshold))continue
        const inv=new Quaternion().copy(body.rotation()).invert()
        for(const point of selected)point.sub(body.translation()).applyQuaternion(inv)
        const bonds=piece.rule.broken,prior=bonds?.size
        const parts=damageParts(track.cells,p,selected,opts,piece.rule)
        const rebar=opts.kind==='rebarConcrete'?inspectRebar(track.cells,parts,p,selected,
          {...opts,rebarThreshold:opts.rebarThreshold??24}):null
        if(bonds&&bonds.size>prior){
          const lost=[...bonds.values()].slice(prior)
          const brick=lost.filter(kind=>kind==='brick').length
          bondDamage.push({step:Math.ceil((tick+stride)/4),brick,mortar:lost.length-brick})
        }
        if(parts.length===1)continue
        // 按首次分裂判定一次。最大块不足一成时已整体散架，保留原有小块近似。
        if(large&&track.step===0)hasCore=parts.some(g=>g.length*10>=cells.length)
        // 大体积首撞后若没有过半的主体，且互撞无法继续解开大块，直接细分堆叠步长。
        if(large&&!mutual&&track.step===0&&parts.every(g=>g.length*2<=cells.length))maxStride=retry?1:2
        breaks.push({step:Math.ceil((tick+stride)/4),mutual:!!event.other,parts:parts.length,
          glass:piece.rule.glass,size:track.cells.length,
          rebarExposed:rebar?.exposed.length??0,rebarBroken:rebar?.broken.length??0})
        for(const group of parts)spawn(group,tick+stride,body,track.step===0?velocity:null,piece.rule)
        live.delete(col.handle)
        world.removeRigidBody(body)
      }
    }
    const remaining=[...live.values()].reduce((s,b)=>s+b.track.cells.length,0)
    if(!impact||remaining!==cells.length)throw Error('接触或体素守恒检查失败')
    let top=0,largest=0,bottom=Infinity
    const unassigned=new Set(cells)
    const v=new Vector3()
    let deepest
    for(const {body,track} of live.values()){
      const q=new Quaternion().copy(body.rotation()),t=body.translation()
      largest=Math.max(largest,track.cells.length)
      for(const c of track.cells){
        if(!unassigned.delete(c))throw Error('体素重复分配')
        v.set(c.x+.5,c.y+.5,c.z+.5).multiplyScalar(p).applyQuaternion(q)
        if(meter&&v.y+t.y<bottom)deepest=track
        bottom=Math.min(bottom,v.y+t.y)
        top=Math.max(top,v.y+t.y+p/2)
      }
    }
    if(unassigned.size||!Number.isFinite(bottom))throw Error('体素丢失或坐标无效')
    if(meter)observe.end({hz:hz/maxStride,...meter,bottom,deepest:deepest.cells.length,count:live.size,largest},live)
    if(bottom < -p){
      if(!retry)return null
      throw Error('体素穿地：'+bottom)
    }
    return {tracks,duration,impact,remaining,top,largest,count:live.size,breaks,bondDamage}
  }finally{
    events.free()
    world.free()
  }
}
