import R from '@dimforge/rapier3d-compat'
import {Vector3,Quaternion} from 'three'
import assert from 'node:assert/strict'

export async function simulate(groups,p) {
  await R.init()
  const w=new R.World({x:0,y:-9.81,z:0})
  w.createCollider(R.ColliderDesc.cuboid(100,.5,100).setTranslation(0,p-.5,0))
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
      if(body.linvel().y < -5 && track.cells.length>100)falling.push(piece)
    }
    w.step()
    for(const piece of falling){
      const {body,track}=piece
      if(body.linvel().y < -4)continue
      // Estimate the first ground contact from the lowest transformed cell.
      const q=new Quaternion().copy(body.rotation()),t=body.translation()
      const v=new Vector3(),point=new Vector3()
      let low=2*p
      for(const c of track.cells){
        v.set(c.x+.5,c.y+.5,c.z+.5).multiplyScalar(p)
        const y=v.clone().applyQuaternion(q).y+t.y
        if(y<low){low=y;point.copy(v)}
      }
      if(low===2*p)continue
      const next=track.cells.filter(c=>Math.hypot((c.x+.5)*p-point.x,
        (c.y+.5)*p-point.y,(c.z+.5)*p-point.z)>2.2)
      if(next.length===track.cells.length)continue
      const parts=components(next)
      hits++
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
  assert.ok(hits>0 && splits>0 && angle>.1)
  w.free()
  return tracks
}
import {components} from './grid.mjs'
