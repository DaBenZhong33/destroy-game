import assert from 'node:assert/strict'
import test from 'node:test'
import R from '@dimforge/rapier3d-compat'
import {createRubble} from '../src/game/physics/rubble.ts'
import {createSignPhysics} from '../src/game/physics/sign.ts'

const still={x:0,y:0,z:0}
const block={id:'front/b1-v1/slab/0',role:'slab',kind:'floor',material:'concrete',
  x:0,y:.3,z:0,width:.6,height:.3,depth:.8}

async function scene(t,parts){
  const sim=await createSignPhysics([],[],15)
  t.after(()=>sim.dispose())
  const debris=new Set(),impacts=[]
  const rubble=createRubble({blueprint:{parts},debris},sim.world,(box,point,speed)=>impacts.push([box.id,point,speed]))
  const meter={starts:0,solveMs:0}
  function tick(all=false){
    if(!rubble.before())return []
    if(all)for(const d of debris)for(const {collider} of d.colliders)
      collider.setActiveEvents(R.ActiveEvents.COLLISION_EVENTS)
    sim.step(undefined,true,(a,b)=>rubble.contact(a,b,'ground'),meter)
    return rubble.after()
  }
  return {sim,debris,rubble,impacts,meter,tick}
}

test('六层复合板筛掉低速接触后与全量上报逐步同姿态、同撞击并可靠停稳',async t=>{
  const groups=Array.from({length:6},(_,i)=>Array.from({length:6},(_,j)=>({...block,
    id:'front/b1-v1/slab/'+(6*i+j),x:(j-2.5)*.2,y:.3+i*.3,width:.2})))
  const actual=await scene(t,groups.flat()),reference=await scene(t,groups.flat())
  for(const s of [actual,reference])for(const boxes of groups)s.rubble.spawn(boxes,0,still,still)
  const state=s=>[...s.debris].map(({body})=>[body.translation(),body.rotation(),body.linvel(),
    body.angvel(),body.isFixed(),body.isSleeping()])
  for(let i=0;i<180;i++){
    assert.deepEqual(actual.tick(),reference.tick(true))
    assert.deepEqual(state(actual),state(reference))
  }
  assert(actual.meter.starts<reference.meter.starts)
  assert(actual.impacts.length>0)
  assert.deepEqual(actual.impacts,reference.impacts)
  assert.deepEqual(actual.rubble.roots(),reference.rubble.roots())
  assert(actual.rubble.stable())
  assert.equal(actual.debris.size,6)
})

test('两块各自未达撞击阈值仍处理迎面相撞，单边快件也能撞醒静止件',async t=>{
  for(const [left,right] of [[1.4,-1.4],[3,0]]){
    const parts=[{...block,x:-.5},{...block,id:'front/b1-v1/slab/1',x:.5}]
    const s=await scene(t,parts)
    s.sim.world.gravity=still
    const [a,b]=parts.map((p,i)=>s.rubble.spawn([p],2,{...still,x:i?right:left},still))
    if(!right){b.age=6;b.body.sleep()}
    for(let i=0;i<15&&!s.impacts.length;i++)s.tick()
    assert.equal(s.impacts.length,2)
    assert(s.impacts.every(([, ,speed])=>speed>=2.65))
    assert(!b.body.isSleeping()&&s.debris.has(a)&&s.debris.has(b))
  }
})

test('复合件纯旋转恢复全部盒的事件，零线速时板端仍能撞击地面',async t=>{
  const parts=[-1.2,1.2].map((x,i)=>({...block,x,id:'front/b1-v1/slab/'+i}))
  const {sim,rubble,tick,impacts}=await scene(t,parts)
  sim.world.gravity=still
  const d=rubble.spawn(parts,2,still,still)
  for(let i=0;i<6;i++)tick()
  for(const z of [0,3,0,3]){
    d.body.setAngvel({...still,z},true)
    rubble.before()
    for(const {collider} of d.colliders){
      assert.equal(collider.activeEvents(),z?R.ActiveEvents.COLLISION_EVENTS:R.ActiveEvents.NONE)
      assert(collider.isEnabled()&&!collider.isSensor())
    }
  }
  for(let i=0;i<8&&!impacts.length;i++)tick()
  assert.equal(impacts.length,1)
  const [[id,point,speed]]=impacts
  assert.equal(id,parts[0].id)
  assert(point[0]<-1&&speed>3)
})
