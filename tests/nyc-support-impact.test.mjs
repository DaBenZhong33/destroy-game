import assert from 'node:assert/strict'
import test from 'node:test'
import {Vector3} from 'three/webgpu'
import {createRubble} from '../src/game/physics/rubble.ts'
import {createSignPhysics} from '../src/game/physics/sign.ts'

const cases=[{sample:true,reload:false},{sample:true,reload:true},
  {sample:false,reload:false},{sample:false,reload:true},
  {sample:true,reload:true,stack:true},{sample:true,reload:true,retract:true}]
for(const {sample,reload,stack,retract} of cases) {
  const label=(sample?'实楼':'非实楼')+(reload?'读档后':'读档前')
  const action=retract?'受撞但支撑未撤，上层不唤醒':stack?'撞走底座后两层依次下落':
    '持握第三件撞走底座，上层立即失托，近邻独立堆始终静止'
  test(label+'：'+action,async t=>{
    const base={id:'slab-b',kind:'floor',material:'concrete',x:0,y:.25,z:0,width:.5,height:.5,depth:.5}
    const top={...base,id:'wall-a',kind:'wall',material:'brick',y:.75}
    if(sample) {
      Object.assign(base,{id:'front/b552817-v1/slab/3',role:'slab'})
      Object.assign(top,{id:'front/b510185-v1/side/246',role:'wall'})
    }
    const pusher={...base,id:sample?'front/b552817-v1/slab/4':'slab-c',x:-1.8,y:.17,height:.34,width:.48}
    // 旁堆落在旧的 4 cm 唤醒扩张范围内，但与受撞堆没有实际接触。
    const parts=[base,top,pusher,...[base,top].map(b=>({...b,id:b.id+'0',z:.53}))]
    if(stack)parts.push({...top,id:'front/b510185-v1/side/247',y:1.25})
    const physics=await createSignPhysics([],[],12)
    t.after(()=>physics.dispose())
    const debris=new Set()
    const r=createRubble({blueprint:{parts},debris},physics.world,()=>{})
    function tick(target) {
      const moving=r.before(target)
      physics.step(undefined,moving,r.contact)
      if(moving)r.after()
    }
    for(const part of parts)r.spawn([part],2,new Vector3(),new Vector3())
    for(let i=0;i<600&&!r.stable();i++)tick()
    assert(r.stable())
    assert.equal(r.roots().get(1),0)
    const saved=r.save()
    if(reload)r.reset(JSON.parse(JSON.stringify(saved)))
    const [lower,upper,held,nearBase,nearTop,cap]=debris
    const start=upper.worldCenter.y
    const checkNeighbour=()=>{
      for(const d of [nearBase,nearTop])assert(d.body.isFixed()||d.body.isSleeping(),'误唤醒相邻堆')
      if(retract)assert(upper.body.isFixed(),'未失托却解除固定')
    }
    r.grab(held)
    const target=new Vector3(2,.18,0)
    for(let i=0;i<360;i++) {
      tick(target)
      if(retract&&r.stats.impacts)target.x=pusher.x
      checkNeighbour()
      if(i===59&&!retract) {
        assert(lower.worldCenter.x>1)
        assert(upper.worldCenter.y<start-.3,'底座移走后仍悬空')
        if(stack)assert(cap.worldCenter.y<.85,'第二层仍悬空')
      }
    }
    assert(r.held&&!r.stable())
    if(retract)assert(Math.abs(lower.worldCenter.x)<.05)
    else assert(held.worldCenter.x>1&&upper.worldCenter.y<.3)
    assert.equal(r.roots().get(upper.serial),retract?lower.serial:'bedrock')
    r.release()
    for(let i=0;i<600;i++) {
      tick()
      checkNeighbour()
    }
    assert(r.stats.impacts>0&&r.stats.splits===0)
    assert(r.stable())
    assert(retract?upper.worldCenter.y===start:upper.worldCenter.y<.3)
    const support=r.roots()
    assert.equal(support.get(upper.serial),retract?lower.serial:'bedrock')
    assert.equal(support.get(nearTop.serial),nearBase.serial)
    if(stack)assert.equal(support.get(cap.serial),upper.serial)
    assert.deepEqual(r.save().map(d=>d.boxes),saved.map(d=>d.boxes))
    for(const [i,d] of [...debris].entries()) {
      assert.equal(d.boxes[0].material,parts[i].material)
      assert.equal(d.body.numColliders(),1)
      assert(d.worldCenter.distanceTo(d.body.collider(0).translation())<1e-5)
    }
  })
}
