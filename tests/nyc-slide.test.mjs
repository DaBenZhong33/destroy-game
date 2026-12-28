import assert from 'node:assert/strict'
import test from 'node:test'
import R from '@dimforge/rapier3d-compat'
import {Vector3} from 'three/webgpu'
import {createRubble} from '../src/game/physics/rubble.ts'

const ready=R.init()
const zero=new Vector3()
const part={id:'front/b1-v1/o/1',role:'wall',kind:'wall',material:'metal',
  x:0,y:.744,z:0,width:.5,height:.5,depth:.5}

async function setup(t) {
  await ready
  // 零重力隔离摩擦切换：盒间保留毫米间隙，不能靠下落或挤压形成额外支点。
  const physics=new R.World(zero)
  t.after(()=>physics.free())
  const debris=new Set()
  const r=createRubble({blueprint:{parts:[part]},debris},physics,()=>{})
  const piece=r.spawn([part],1,zero,zero)
  piece.body.sleep()
  r.after()
  const mover=r.spawn([{...part,x:5}],1,new Vector3(1,0,0),zero)
  function check(sliding) {
    const c=piece.body.collider(0)
    assert.equal(c.friction(),sliding?0:Math.fround(.65))
    assert.equal(c.frictionCombineRule(),sliding?R.CoefficientCombineRule.Min:R.CoefficientCombineRule.Average)
  }
  function tick(n) {
    for(let i=0;i<n;i++) {
      r.before()
      physics.step()
      r.after()
    }
    assert(mover.worldCenter.x>5&&!mover.body.isSleeping()&&!r.stable())
  }
  function fixed(...boxes) {
    const d=r.spawn(boxes,1,zero,zero)
    d.body.setBodyType(R.RigidBodyType.Fixed,false)
    return d
  }
  const floor=(x=0)=>physics.createCollider(R.ColliderDesc.cuboid(.3,.1,.3).setTranslation(x,-.1,0))
  const base={...part,y:.25}
  check(true)
  return {physics,r,piece,check,tick,fixed,floor,base}
}

test('滑移件经静止残骸持续接地后恢复摩擦，不等其他件停稳或强冻',async t=>{
  const {r,piece,check,tick,fixed,floor,base}=await setup(t)
  const lower=fixed(base)
  floor()
  piece.body.setLinvel({x:.2,y:0,z:0},true)
  tick(5)
  check(true)
  tick(60)
  check(false)
  assert.equal(r.roots().get(lower.serial),'bedrock')
  assert(piece.worldCenter.x>.1)
  assert(piece.body.isDynamic()&&!piece.body.isSleeping())
  assert.equal(r.stats.splits,0)
})

test('瞬时接触、撤掉链底和反复更换静态支点不能累计成连续支撑',async t=>{
  const {physics,check,tick,fixed,floor,base}=await setup(t)
  fixed(base)
  for(let i=0;i<6;i++) {
    const support=floor()
    tick(12)
    check(true)
    physics.removeCollider(support,true)
  }
  tick(50)
  check(true)
  floor()
  tick(60)
  check(false)
})

test('滑移件贴住侧壁、下方隔空或只有传感器时不恢复摩擦',async t=>{
  const {physics,check,tick}=await setup(t)
  physics.createCollider(R.ColliderDesc.cuboid(.25,1,.25).setTranslation(.5,.74,0))
  physics.createCollider(R.ColliderDesc.cuboid(.25,.25,.25).setTranslation(0,.24,0))
  physics.createCollider(R.ColliderDesc.cuboid(.25,.25,.25).setTranslation(0,.246,0).setSensor(true))
  tick(80)
  check(true)
})

test('固定残骸互托无根时不得结束滑移，补上真实支点后方可恢复',async t=>{
  const {r,check,tick,fixed,floor,base}=await setup(t)
  const a=fixed(base,{...part,x:1},{...base,x:2})
  const b=fixed({...base,x:1},{...part,x:2})
  // 两处反向搭接，中间没有通向静态地面的出口。
  tick(60)
  assert.equal(r.roots().get(a.serial),null)
  assert.equal(r.roots().get(b.serial),null)
  check(true)
  floor(1)
  tick(60)
  check(false)
})
