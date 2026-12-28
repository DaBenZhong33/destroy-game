import assert from 'node:assert/strict'
import test from 'node:test'
import {Vector3} from 'three/webgpu'
import {createRubble} from '../src/game/physics/rubble.ts'
import {createSignPhysics} from '../src/game/physics/sign.ts'

test('撞走读档底座时，八米外的独立堆不被唤醒或移位',async t=>{
  const block=(id,x,y,z,height=.5)=>({id:'front/b552817-v1/slab/'+id,role:'slab',kind:'floor',
    x,y,z,width:.5,height,depth:.5,material:'concrete'})
  const parts=[block(0,0,.25,0),block(1,0,.75,0),block(2,-1.8,.17,0,.34),
    block(3,0,.25,8),block(4,0,.75,8)]
  const physics=await createSignPhysics([],[],12)
  t.after(()=>physics.dispose())
  const debris=new Set()
  const rubble=createRubble({blueprint:{parts},debris},physics.world,()=>{})
  function tick(target) {
    const moving=rubble.before(target)
    physics.step(undefined,moving,rubble.contact)
    if(moving)rubble.after()
  }
  for(const p of parts)rubble.spawn([p],2,new Vector3(),new Vector3())
  for(let n=0;n<600&&!rubble.stable();n++)tick()
  assert(rubble.stable())
  assert.equal(rubble.roots().get(4),3)
  rubble.reset(JSON.parse(JSON.stringify(rubble.save())))
  const [base,top,pusher,...far]=debris
  const initial=far.map(d=>d.body.translation())
  rubble.grab(pusher)
  const target=new Vector3(2,.18,0)
  for(let n=0;n<960;n++) {
    if(n===360) {
      assert(base.worldCenter.x>1&&top.worldCenter.y<.3)
      assert.equal(rubble.roots().get(top.serial),'bedrock')
      rubble.release()
    }
    tick(n<360?target:undefined)
    for(const [i,d] of far.entries()) {
      assert(d.body.isFixed(),'远处堆被唤醒，步号 '+n)
      assert.deepEqual(d.body.translation(),initial[i])
    }
  }
  assert(rubble.stable()&&rubble.stats.impacts>0&&!rubble.stats.splits)
  assert.equal(rubble.roots().get(far[1].serial),far[0].serial)
})
