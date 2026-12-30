import R from '@dimforge/rapier3d-compat'
import {Vector3,Quaternion} from 'three'
import assert from 'node:assert/strict'
import {assertPitch} from './pitch.mjs'

export async function simulate(groups,p,damage=true) {
  assertPitch(p)
  const minCells=Math.round(.8/p**3) // 保持原实验的 0.8 立方米撞损门槛。
  await R.init()
  const w=new R.World({x:0,y:-9.81,z:0})
  const ground=w.createCollider(R.ColliderDesc.cuboid(100,.5,100).setTranslation(0,p-.5,0)
    .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS))
  const events=new R.EventQueue(true)
  const tracks=[],live=new Set(),times=[]
  let hits=0,splits=0,loss=0,angle=0
  function add(cells,step,parent){
    const desc=R.RigidBodyDesc.dynamic()
    if(parent){
      const t=parent.translation()
      desc.setTranslation(t.x,t.y,t.z).setRotation(parent.rotation())
    }
    const body=w.createRigidBody(desc)
    const coords=Int32Array.from(cells.flatMap(c=>[c.x,c.y,c.z]))
    const col=w.createCollider(R.ColliderDesc.voxels(coords,{x:p,y:p,z:p}),body)
    if(parent){
      body.setLinvel(parent.velocityAtPoint(body.worldCom()),true)
      body.setAngvel(parent.angvel(),true)
    }
    const track={cells,step,frames:[]}
    tracks.push(track)
    live.add({body,col,track})
  }
  for(const g of groups)if(!g.anchored)add(g.parts.flat(),0)
  const initial=live.size
  for(let step=0;step<240;step++){
    const t0=performance.now()
    const falling=[]
    for(const piece of live){
      const {body,track}=piece
      const t=body.translation(),q=body.rotation()
      const pose=[t.x,t.y,t.z,q.x,q.y,q.z,q.w]
      assert.ok(pose.every(Number.isFinite))
      track.frames.push(pose)
      angle=Math.max(angle,2*Math.acos(Math.min(1,Math.abs(q.w))))
      if(body.linvel().y < -5 && track.cells.length>minCells)falling.push(piece)
    }
    w.step(events)
    const contacts=new Set()
    events.drainContactForceEvents(e=>{
      if(e.totalForceMagnitude()<=0)return
      if(e.collider1()===ground.handle)contacts.add(e.collider2())
      if(e.collider2()===ground.handle)contacts.add(e.collider1())
    })
    for(const piece of falling){
      const {body,track}=piece
      if(!contacts.has(piece.col.handle))continue
      // Select a measured ground contact, not a synthetic point at the center.
      const center=body.worldCom()
      let distance=Infinity,location
      w.contactPair(ground,piece.col,(m,flipped)=>{
        for(let j=0;j<m.numContacts();j++){
          const a=flipped?m.localContactPoint2(j):m.localContactPoint1(j)
          const d=Math.hypot(a.x-center.x,a.z-center.z)
          if(d<distance){distance=d;location=a}
        }
      })
      if(!location)continue
      hits++
      if(!damage)continue
      const point=new Vector3().copy(location).add(ground.translation())
        .sub(body.translation()).applyQuaternion(new Quaternion().copy(body.rotation()).invert())
      const next=track.cells.filter(c=>Math.hypot((c.x+.5)*p-point.x,
        (c.y+.5)*p-point.y,(c.z+.5)*p-point.z)>2.2)
      if(next.length===track.cells.length)continue
      const parts=components(next)
      loss+=track.cells.length-next.length
      if(parts.length>1)splits++
      for(const cells of parts)add(cells,step+1,body)
      live.delete(piece)
      w.removeRigidBody(body)
    }
    times.push(performance.now()-t0)
  }
  const remaining=[...live].reduce((s,b)=>s+b.track.cells.length,0)
  assert.equal(remaining+loss,groups.reduce((s,g)=>s+(g.anchored?0:g.count),0))
  times.sort((a,b)=>a-b)
  console.log({initial,hits,splits,loss,end:live.size,angle,median:times[120],p95:times[227],max:times.at(-1)})
  console.log({damage,drop:-tracks.at(-1).frames.at(-1)[1]})
  assert.ok(hits>0)
  if(!damage)assert.equal(loss,0)
  events.free()
  w.free()
  return tracks
}
import {components} from './grid.mjs'
