import assert from 'node:assert/strict'
import test from 'node:test'
import R from '@dimforge/rapier3d-compat'
import {grounding} from '../src/game/physics/grounding.ts'

const ready=R.init()
const box=(x,y,z=0)=>R.ColliderDesc.cuboid(.1,.1,.1).setTranslation(x,y,z)
async function setup(t) {
  await ready
  const world=new R.World({x:0,y:-9.81,z:0})
  t.after(()=>world.free())
  const debris=[]
  function piece(...boxes) {
    const body=world.createRigidBody(R.RigidBodyDesc.fixed())
    for(const b of boxes)world.createCollider(b,body)
    debris.push({body,serial:debris.length})
    return body
  }
  return {world,piece,debris}
}

test('实楼落稳：冻结与休眠堆叠可穿过编号 0 追溯到实际支点，撤走后整堆失托',async t=>{
  const {world,piece,debris}=await setup(t)
  const base=world.createCollider(box(0,-.1))
  piece(box(0,.1))
  piece(box(0,.3))
  const top=piece(box(0,.5))
  top.setBodyType(R.RigidBodyType.Dynamic,true)
  world.step()
  top.sleep()
  const find=h=>h===base.handle?'front/b1-v1/foundation/0':undefined
  const order=[...debris].reverse()
  const graph=grounding(world,order,find)
  assert.deepEqual([...graph.values()],[1,0,'front/b1-v1/foundation/0'])
  world.removeCollider(base,true)
  world.step()
  top.sleep()
  assert.deepEqual([...grounding(world,debris).values()],[null,null,null])
})

test('实楼落稳：互相托住的复合残骸不能构成悬空闭环，只有接地后才能承重',async t=>{
  const {world,piece,debris}=await setup(t)
  piece(box(-1,1),box(1,1.2))
  piece(box(-1,1.2),box(1,1))
  piece(box(1,1.4))
  world.step()
  assert.deepEqual([...grounding(world,debris).values()],[null,null,null])
  world.createCollider(box(1,.8))
  world.step()
  assert.deepEqual([...grounding(world,debris).values()],[1,'bedrock',0])
})

test('实楼落稳：旋转实体角点可支撑；包围盒空角、侧壁、传感器和厘米空隙不算',async t=>{
  const {world,piece,debris}=await setup(t)
  const q={x:0,y:0,z:Math.sin(Math.PI/8),w:Math.cos(Math.PI/8)}
  const slope=x=>R.ColliderDesc.cuboid(1,.1,.1).setRotation(q).setTranslation(x,1,0)
  const foot=1-1.1/Math.SQRT2
  world.createCollider(box(-.9/Math.SQRT2,foot-.1))
  world.createCollider(box(4+.9/Math.SQRT2,foot-.1))
  world.createCollider(box(8.2,1))
  world.createCollider(box(12,.8).setSensor(true))
  world.createCollider(box(16,.79))
  for(const b of [slope(0),slope(4),box(8,1),box(12,1),box(16,1)])piece(b)
  world.step()
  assert.deepEqual([...grounding(world,debris).values()],['bedrock',null,null,null,null])
})
