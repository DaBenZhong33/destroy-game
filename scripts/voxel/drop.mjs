import R from '@dimforge/rapier3d-compat'
import {Quaternion,Vector3} from 'three'
import {components} from './grid.mjs'
import {erode,regions} from './energy.mjs'

const ready=R.init()
export async function drop(cells,p,opts){
  await ready
  const world=new R.World({x:0,y:-9.81,z:0})
  const events=new R.EventQueue(true)
  const hz=240
  world.timestep=1/hz
  const ground=world.createCollider(R.ColliderDesc.cuboid(120,.5,120).setTranslation(0,-.5,0)
    .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS))
  const live=new Map(),tracks=[]
  let loss=0,impact=null
  const duration=Math.ceil((Math.sqrt(2*opts.height/9.81)+2)*60)
  const offset=opts.height-cells.reduce((v,c)=>Math.min(v,c.y),Infinity)*p

  function spawn(group,tick,parent){
    const desc=R.RigidBodyDesc.dynamic().setTranslation(0,offset,0)
    if(parent){
      const a=parent.translation()
      desc.setTranslation(a.x,a.y,a.z).setRotation(parent.rotation())
    }
    const body=world.createRigidBody(desc)
    const coords=Int32Array.from(group.flatMap(c=>[c.x,c.y,c.z]))
    const col=world.createCollider(R.ColliderDesc.voxels(coords,{x:p,y:p,z:p}),body)
    if(parent){
      body.setLinvel(parent.velocityAtPoint(body.worldCom()),true)
      body.setAngvel(parent.angvel(),true)
    }
    const track={cells:group,step:Math.ceil(tick/4),frames:[]}
    tracks.push(track)
    live.set(col.handle,{body,col,track,eligible:parent?tick+opts.cooldown*hz:0})
  }

  try{
    spawn(cells,0)
    const reference=live.values().next().value.body.mass()
    for(let tick=0;tick<duration*4;tick++){
      for(const piece of live.values()){
        const {body,track}=piece
        if(tick%4===0){
          const t=body.translation(),q=body.rotation()
          track.frames.push([t.x,t.y,t.z,q.x,q.y,q.z,q.w])
        }
        piece.velocity=body.linvel()
        piece.spin=body.angvel()
        piece.center=body.worldCom()
      }
      world.step(events)
      const contacts=new Set()
      events.drainContactForceEvents(e=>{
        if(e.totalForceMagnitude()<=0)return
        if(e.collider1()===ground.handle)contacts.add(e.collider2())
        if(e.collider2()===ground.handle)contacts.add(e.collider1())
      })
      for(const handle of contacts){
        const piece=live.get(handle)
        if(!piece||tick<piece.eligible)continue
        const {col,body,velocity,spin,center,track}=piece
        if(impact&&(!opts.damage||track.cells.length<=100))continue
        const points=[]
        world.contactPair(ground,col,(m,flip)=>{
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
        if(!opts.damage)continue
        const inv=new Quaternion().copy(body.rotation()).invert()
        for(const point of selected)point.sub(body.translation()).applyQuaternion(inv)
        const next=erode(track.cells,p,selected,body.mass()/reference,opts)
        if(next.length===track.cells.length)continue
        loss+=track.cells.length-next.length
        for(const group of components(next))spawn(group,tick+1,body)
        live.delete(handle)
        world.removeRigidBody(body)
      }
    }
    const remaining=[...live.values()].reduce((s,b)=>s+b.track.cells.length,0)
    if(!impact||remaining+loss!==cells.length)throw Error('接触或体素守恒检查失败')
    return {tracks,duration,impact,loss,count:live.size}
  }finally{
    events.free()
    world.free()
  }
}
