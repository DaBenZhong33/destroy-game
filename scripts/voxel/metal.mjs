import R from '@dimforge/rapier3d-compat'
import {Quaternion,Vector3} from 'three'
import {materials} from '../../src/game/engine/materials.ts'
import {linkedComponents} from './grid.mjs'
import {assertPitch,pitch} from './pitch.mjs'

export const metalDefaults={metalYield:9,metalBreak:24}
// 试件与支点尺寸用米表示，仅在生成格子时换算为格数。
const halfSpan=2.4
export const beamHalfSection=.2
export function sampleMetalBeam(){
  const cells=[]
  const span=Math.round(halfSpan/pitch),radius=Math.round(beamHalfSection/pitch)
  for(let x=-span;x<span;x++)for(let y=0;y<2*radius;y++)for(let z=-radius;z<radius;z++){
    cells.push({x,y,z,material:'metal',role:'beam',grain:'x',color:materials.metal.color})
  }
  return cells
}

// Residual bend after unloading. Speeds are experimental normal speeds in m/s.
// A segment transforms a local point v to Rz(angle) * v + offset, in metres.
function segment(cells,pivot,angle){
  const c=Math.cos(angle),s=Math.sin(angle)
  const offset={x:pivot.x*(1-c)+pivot.y*s,y:pivot.y*(1-c)-pivot.x*s,z:0}
  return {cells,pivot,angle,offset}
}

export function bendMetal(cells,p,impact,rule={}){
  assertPitch(p)
  const {threshold=metalDefaults.metalYield,breakThreshold=metalDefaults.metalBreak,maxAngle=Math.PI/3}=rule
  if(!(threshold>=0&&breakThreshold>threshold))throw Error('断裂速度必须大于屈服速度')
  const straight=()=>({
    parts:cells.length?[cells]:[],
    segments:cells.length?[segment(cells,{x:0,y:0,z:0},0)]:[],
    angle:0,yielded:false,broken:false
  })
  if(impact.speed<=threshold||!cells.length)return straight()
  let lo=Infinity,hi=-Infinity,bottom=Infinity,top=-Infinity
  for(const c of cells){
    lo=Math.min(lo,c.x)
    hi=Math.max(hi,c.x+1)
    bottom=Math.min(bottom,c.y)
    top=Math.max(top,c.y+1)
  }
  if(hi-lo<2)return straight()
  const x=impact.x===undefined?(lo+hi)/2:impact.x/p
  const cut=Math.max(lo+1,Math.min(hi-1,Math.round(x)))
  // Pivot about the struck edge so the two rigid sections open without overlap.
  const fromAbove=impact.y>(bottom+top)*p/2
  const pivot={x:cut*p,y:(fromAbove?top:bottom)*p,z:0}
  const broken=impact.speed>=breakThreshold
  const angle=maxAngle*(broken?1:(impact.speed-threshold)/(breakThreshold-threshold))
  const left=c=>c.x<cut
  const sections=linkedComponents(cells,(a,b)=>left(a)===left(b))
  const segments=sections.map(group=>{
    const sign=left(group[0])===fromAbove?-1:1
    return segment(group,pivot,sign*angle/2)
  })
  return {parts:broken?sections:[cells],segments,angle,yielded:true,broken}
}

// 金属梁专用的落锤试验。支点顶棱与梁底中心重合，落差从顶棱起算。
export function anvil(p){
  assertPitch(p)
  const height=1.6,depth=.8
  const profile=[[-.4,0],[.4,0],[.4,1],[0,height],[-.4,1]]
  return {profile,height,depth}
}

const axisZ=new Vector3(0,0,1)
export function bendProgress(metal,frame){
  const t=Math.min(1,Math.max(0,(frame-metal.start)/(metal.end-metal.start)))
  return metal.broken?t:t*(2-t)
}

// 对称试件仅在断裂前沿竖直导向运动。两个矩形碰撞体共享一个刚体和同一条转轴。
export function dropMetal(world,events,cells,p,opts,duration){
  const {profile,height,depth}=anvil(p)
  const points=[-depth/2,depth/2].flatMap(z=>profile.flatMap(([x,y])=>[x,y,z]))
  const support=world.createCollider(R.ColliderDesc.convexHull(new Float32Array(points))
    .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS))
  const beam=world.createRigidBody(R.RigidBodyDesc.dynamic().enabledTranslations(false,true,false)
    .lockRotations().setCcdEnabled(true).setTranslation(0,height+opts.height,0))
  const half=halfSpan/2
  const box=()=>R.ColliderDesc.cuboid(half,beamHalfSection,beamHalfSection).setDensity(materials.metal.density)
    .setFriction(.18).setFrictionCombineRule(R.CoefficientCombineRule.Min)
  const sides=[-1,1].map(sign=>{
    const center=new Vector3(sign*half,beamHalfSection,0)
    const col=world.createCollider(box().setTranslation(center.x,center.y,0),beam)
    return {center,col,sign}
  })
  const tracks=[],breaks=[]
  function record(body,group,step){
    const track={cells:group,step,frames:[]}
    tracks.push(track)
    return {body,track}
  }
  let live=[record(beam,cells,0)],impact,metal
  for(let tick=0;tick<duration*4;tick++){
    const frame=tick/4
    if(metal?.yielded&&frame>metal.start&&frame<=metal.end){
      const fraction=bendProgress(metal,frame)
      for(const {center,col,sign} of sides){
        const q=new Quaternion().setFromAxisAngle(axisZ,-sign*metal.angle*fraction/2)
        col.setRotationWrtParent(q)
        col.setTranslationWrtParent(center.clone().applyQuaternion(q))
      }
      beam.recomputeMassPropertiesFromColliders()
      if(metal.broken&&frame===metal.end){
        live=metal.segments.map(({cells,angle})=>{
          const {x,y,z}=beam.translation()
          const q=new Quaternion().setFromAxisAngle(axisZ,angle)
          const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x,y,z)
            .setRotation(q).setCcdEnabled(true))
          world.createCollider(box().setTranslation(cells[0].x<0?-half:half,beamHalfSection,0),body)
          // 断口保留转速，质心速度取转轴平动加绕轴速度。
          const spin=new Vector3(0,0,angle*60/(metal.end-metal.start))
          const arm=new Vector3().copy(body.worldCom()).sub(beam.translation())
          body.setAngvel(spin,true)
          body.setLinvel(arm.crossVectors(spin,arm).add(beam.linvel()),true)
          return record(body,cells,frame)
        })
        world.removeRigidBody(beam)
        breaks.push({step:frame,parts:live.length,size:cells.length,mutual:false,rebarExposed:0,rebarBroken:0})
      }
    }
    if(tick%4===0)for(const {body,track} of live){
      const t=body.translation(),q=body.rotation()
      track.frames.push([t.x,t.y,t.z,q.x,q.y,q.z,q.w])
    }
    const speed=impact?0:-beam.linvel().y
    world.step(events)
    events.drainContactForceEvents(e=>{
      if(impact||e.totalForceMagnitude()<=0)return
      if(e.collider1()!==support.handle&&e.collider2()!==support.handle)return
      const step=Math.ceil((tick+1)/4)
      impact={speed,step,zones:1,x:0,y:0,z:0}
      const bend=bendMetal(cells,p,{...impact,speed:opts.damage?speed:0},{
        threshold:opts.metalYield,breakThreshold:opts.metalBreak
      })
      metal={...bend,start:step,end:step+10}
    })
  }
  const assigned=live.flatMap(({track})=>track.cells)
  const unique=new Set(assigned)
  if(!impact||assigned.length!==cells.length||unique.size!==cells.length||cells.some(c=>!unique.has(c)))
    throw Error('金属梁接触或体素守恒检查失败')
  let top=0,bottom=Infinity
  for(const {body} of live)for(let i=0;i<body.numColliders();i++){
    const col=body.collider(i),q=col.rotation()
    const up=new Vector3(0,1,0).applyQuaternion(new Quaternion().copy(q).invert())
    const extent=half*Math.abs(up.x)+beamHalfSection*(Math.abs(up.y)+Math.abs(up.z))
    top=Math.max(top,col.translation().y+extent)
    bottom=Math.min(bottom,col.translation().y-extent)
  }
  if(!Number.isFinite(bottom)||bottom < -p*.05)throw Error('金属梁穿地：'+bottom)
  const largest=Math.max(...live.map(piece=>piece.track.cells.length))
  return {tracks,duration,impact,metal,remaining:assigned.length,top,largest,count:live.length,breaks,bondDamage:[]}
}
