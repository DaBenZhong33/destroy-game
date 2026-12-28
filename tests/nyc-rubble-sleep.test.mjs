import assert from 'node:assert/strict'
import test from 'node:test'
import R from '@dimforge/rapier3d-compat'
import {Vector3} from 'three/webgpu'
import {createRubble} from '../src/game/physics/rubble.ts'

const ready=R.init()
const still=new Vector3()
const brick={id:'front/b510185-v1/side/246',role:'wall',kind:'wall',material:'brick',
  x:0,y:.25,z:0,width:.5,height:.5,depth:.5}
const slab={...brick,id:'front/b552817-v1/slab/3',role:'slab',kind:'floor',material:'concrete'}

async function setup(t) {
  await ready
  const physics=new R.World({x:0,y:-9.81,z:0})
  const events=new R.EventQueue(true)
  t.after(()=>{events.free();physics.free()})
  const debris=new Set()
  const rubble=createRubble({blueprint:{parts:[brick,slab]},debris},physics,()=>{})
  const spawn=(b,v=still)=>rubble.spawn([b],2,v,still)
  physics.createCollider(R.ColliderDesc.cuboid(8,.1,2).setTranslation(0,-.1,0))
  const tick=(n=1,target)=>{
    for(let i=0;i<n;i++) {
      rubble.before(target)
      physics.step(events)
      events.drainCollisionEvents((a,b,start)=>{if(start)rubble.contact(a,b)})
      rubble.after()
    }
  }
  function settled() {
    for(let i=0;i<600&&!rubble.stable();i++)tick()
    assert(rubble.stable())
    const graph=rubble.roots()
    assert.equal(graph.size,debris.size)
    assert(![...graph.values()].includes(null))
  }
  return {physics,rubble,debris,spawn,tick,settled}
}

for(const reload of [false,true])test('实楼休眠：未劈开的撞击仍能唤醒'+(reload?'读档后':'落稳的')+'残墙，不波及远处',async t=>{
  const {rubble,debris,spawn,tick,settled}=await setup(t)
  spawn(brick)
  spawn({...slab,x:5})
  settled()
  if(reload)rubble.reset(rubble.save())
  const [target,far]=debris
  const impacts=rubble.stats.impacts
  spawn({...slab,x:-1.5,y:.46},{x:6,y:0,z:0})
  for(let i=0;i<30&&rubble.stats.impacts===impacts;i++)tick()
  assert(rubble.stats.impacts>impacts)
  assert(debris.has(target)&&target.body.isDynamic()&&!target.body.isSleeping())
  assert(far.body.isFixed()||far.body.isSleeping())
  settled()
  assert.equal(debris.size,3)
  assert.equal(rubble.stats.splits,0)
})

test('实楼休眠：提起底座使另一栋的残墙下落，保留原件、材料、切口及碰撞盒',async t=>{
  const {rubble,spawn,tick,settled}=await setup(t)
  const pieces=[-.18,.18].map(x=>({...slab,x,width:.14}))
  const base=rubble.spawn(pieces,2,still,still)
  const top=spawn({...brick,y:.75})
  settled()
  assert.equal(rubble.roots().get(top.serial),base.serial)
  const ray=x=>rubble.hit(new Vector3(x,base.worldCenter.y,-1),new Vector3(0,0,1),2)
  assert.equal(ray(0),undefined)
  assert.equal(ray(.18).piece,base)
  rubble.grab(base)
  assert(!rubble.stable()&&base.body.isDynamic()&&top.body.isDynamic()&&!top.body.isSleeping())
  tick(45,new Vector3(2,.26,0))
  rubble.release()
  settled()
  assert(base.worldCenter.x>1&&top.worldCenter.y<.3)
  assert.equal(base.body.numColliders(),2)
  assert.deepEqual(base.boxes,pieces)
  assert.equal(top.boxes[0].id,brick.id)
  assert.equal(top.boxes[0].material,'brick')
  for(let i=0;i<2;i++) {
    const box=base.boxes[i],c=base.body.collider(i)
    assert(new Vector3().copy(box).applyMatrix4(base.matrix).distanceTo(c.translation())<1e-5)
    assert(Math.abs(c.halfExtents().x-box.width*.493)<1e-6)
  }
})

test('实楼休眠：撤掉底座重新落地，上层薄片不能悬空，原编号和体积不变',async t=>{
  const {physics,rubble,debris,spawn,tick,settled}=await setup(t)
  const base=physics.createCollider(R.ColliderDesc.cuboid(.5,.5,.5).setTranslation(0,.5,0))
  const pillar=spawn({...slab,y:1.25})
  const cap=spawn({...brick,y:1.52,height:.04})
  settled()
  assert.equal(rubble.roots().get(cap.serial),pillar.serial)
  const before=rubble.save().map(d=>d.boxes)
  physics.removeCollider(base,true)
  rubble.wakeAt([{...slab,y:.5,width:1,height:1,depth:1}])
  assert([...debris].every(d=>d.body.isDynamic()&&!d.body.isSleeping()))
  tick(15)
  assert(cap.worldCenter.y<1.4)
  settled()
  assert(cap.worldCenter.y<.55)
  assert.deepEqual(rubble.save().map(d=>d.boxes),before)
})

test('实楼休眠：无根件解困断裂不减材，子件须有支撑才恢复摩擦',async t=>{
  const {rubble,debris,spawn,settled}=await setup(t)
  const wall=spawn({...brick,y:1.5})
  // 模拟被侧向夹住后连续两次进入休眠，第二次才允许沿长轴断开。
  for(let i=0;i<2;i++) {
    wall.body.sleep()
    rubble.after()
    assert(!rubble.stable())
  }
  assert.equal(rubble.stats.splits,1)
  assert.equal(debris.size,2)
  const volume=()=>[...debris].flatMap(d=>d.boxes).reduce((v,b)=>v+b.width*b.height*b.depth,0)
  assert.equal(volume(),.125)
  for(const d of debris) {
    assert(d.body.isDynamic()&&!d.body.isSleeping())
    assert.equal(d.body.collider(0).friction(),0)
    assert.equal(d.body.collider(0).frictionCombineRule(),R.CoefficientCombineRule.Min)
  }
  settled()
  assert.equal(volume(),.125)
  for(const d of debris) {
    assert.equal(d.body.collider(0).friction(),Math.fround(.65))
    assert.equal(d.body.collider(0).frictionCombineRule(),R.CoefficientCombineRule.Average)
    assert.equal(d.boxes[0].id,brick.id)
    assert.equal(d.boxes[0].material,brick.material)
  }
})
