import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,Matrix4} from 'three/webgpu'
import {realtimeClock} from '../src/game/app/realtime.ts'
import {encodeGeometry,decodeGeometry} from '../src/game/app/frames.ts'
import {WorldState,blueprint} from '../src/game/world/state.ts'
import {debrisRay} from '../src/game/physics/rubble.ts'
import {collapse} from '../src/game/destruction/collapse.ts'

test('独立时钟按真实截止时间求解，长帧分批追赶，暂停和恢复不补停顿时间',()=>{
  let now=200
  const steps=[]
  const clock=realtimeClock(()=>now,(dt,t)=>{assert.equal(dt,1/60);steps.push(t)})
  assert.equal(clock.pump().steps,0)
  clock.resume()
  now+=250
  assert.deepEqual([clock.pump().steps,clock.pump().steps,clock.pump().steps],[6,6,3])
  assert(steps.every((at,i)=>Math.abs(at-200-(i+1)*1000/60)<1e-8))
  clock.pause()
  now+=180000
  assert.equal(clock.pump().steps,0)
  clock.resume()
  now+=17
  assert.equal(clock.pump().steps,1)
  assert(Math.abs(steps.at(-1)-now+1/3)<1e-6)
})

test('单步超预算即让出执行权，未完成的步仍按截止时间推进',()=>{
  let now=0
  const times=[]
  const clock=realtimeClock(()=>now,(_,at)=>{times.push(at);if(times.length===1)now+=110})
  clock.resume()
  now=100
  assert.equal(clock.pump().steps,1)
  assert.equal(clock.pump().steps,6)
  assert.equal(clock.pump().steps,5)
  assert(Math.abs(times.at(-1)-200)<1e-6)
})

test('路面首击凹痕和未削掉盒子的材质损伤也能单独发送、续凿和全量恢复',()=>{
  const road={id:'road/sidewalk',kind:'floor',x:0,y:0,z:0,width:2,depth:2,height:.2,material:'concrete',color:0}
  const beam={...road,id:'beam',kind:'panel',role:'beam',x:5,material:'metal'}
  const initial=blueprint({buildings:[],sidewalks:[],curbs:[]},[],[road,beam])
  const world=new WorldState(initial),mirror=new WorldState(initial,false)
  const parts=new Map(initial.parts.map(b=>[b.id,b]))
  const noop=()=>{}
  const building=collapse(world,{parts,effects:{burst:noop,blocks:{emit:noop}}},
    {replace:noop,remove:noop,rubble:{hit:noop}})
  const receive=decodeGeometry(mirror,parts)
  const capture=encodeGeometry(world)
  const chisel=()=>{
    assert(building.strike(new Vector3(.05,1,.05),new Vector3(0,-1,0),false,true))
    building.step()
  }
  chisel()
  assert(!world.remnants.has(road.id))
  assert.equal(world.surfaceRevision,0)
  receive.apply(structuredClone(capture()),false)
  assert.equal(mirror.cuts.get(road.id).length,1)
  assert.equal(capture().fixed.length,0)
  // 擦过梁端，冲击影响材质，但接触点在实心盒以外。
  building.crush({id:beam.id,point:[7,0,0],mass:50,speed:13})
  building.step()
  assert(!world.remnants.has(beam.id))
  assert(world.materialStates.get(beam.id).bend.yielded)
  const damage=structuredClone(capture())
  assert.deepEqual(damage.fixed.map(f=>f.id),[beam.id])
  receive.apply(damage,false)
  assert.deepEqual(mirror.materialStates,world.materialStates)
  const resume=encodeGeometry(world)
  const full=structuredClone(resume())
  mirror.reset(false)
  receive.apply(full,true)
  assert.deepEqual(mirror.cuts,world.cuts)
  assert.deepEqual(mirror.materialStates,world.materialStates)
  chisel()
  assert(world.remnants.has(road.id))
  const packet=structuredClone(resume())
  assert.deepEqual(packet.fixed.map(f=>f.id),[road.id])
  receive.apply(packet,false)
  assert.equal(mirror.cuts.get(road.id).length,2)
  assert.deepEqual(mirror.remnants,world.remnants)
})

test('跨线程余料、姿态、材质和二次断裂逐次投影，相同姿态对象可复用',()=>{
  const part={id:'fixture',kind:'panel',x:0,y:1,z:0,width:2,height:2,depth:.1,material:'glass',color:0}
  const initial=blueprint({buildings:[],sidewalks:[],curbs:[]},[],[part])
  const world=new WorldState(initial),mirror=new WorldState(initial,false)
  const receive=decodeGeometry(mirror,new Map([[part.id,part]]))
  let capture=encodeGeometry(world)
  function send(full=false){
    const packet=capture()
    const copy=structuredClone(packet,{transfer:[packet.poses.buffer]})
    assert.equal(packet.poses.byteLength,0)
    receive.apply(copy,full)
    return copy
  }
  send(true)
  world.missing.add(part.id)
  world.remnants.set(part.id,[])
  world.supports.retained.set(part.id,[])
  world.refreshSurfaces([part.id])
  const d={serial:4,center:new Vector3(0,1,0),worldCenter:new Vector3(0,1,0),boxes:[part],
    matrix:new Matrix4(),material:{brokenBonds:[]},materialRevision:0,level:0,radiusSq:3,span:2}
  world.debris.add(d)
  assert.equal(send().added.length,1)
  assert.deepEqual(mirror.surfaces,[])
  assert(mirror.missing.has(part.id) && mirror.supports.retained.has(part.id))
  const [first]=mirror.debris
  const hit=debrisRay(mirror.debris)
  const origin=new Vector3(0,1,4),dir=new Vector3(0,0,-1)
  assert.equal(hit(origin,dir,5).piece,first)
  d.worldCenter.x=3
  d.matrix.makeTranslation(3,0,0)
  const packet=send()
  assert(!packet.added.length&&!packet.fixed.length&&!packet.removed.length)
  assert.equal([...mirror.debris][0],first)
  assert(!hit(origin,dir,5))
  origin.x=3
  assert.equal(hit(origin,dir,5).piece,first)
  d.material.brokenBonds.push('a')
  d.materialRevision++
  send()
  assert.deepEqual(first.material.brokenBonds,['a'])
  world.debris.clear()
  world.debris.add({...d,serial:5})
  world.debris.add({...d,serial:6})
  assert.deepEqual(send().removed,[4])
  assert.deepEqual([...mirror.debris].map(b=>b.serial),[5,6])
  capture=encodeGeometry(world)
  send(true)
  assert.equal(mirror.debris.size,2)
  receive.clear()
  mirror.reset(false)
  assert.equal(mirror.debris.size,0)
  assert(!mirror.missing.size && !mirror.remnants.size)
})
