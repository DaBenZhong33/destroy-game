import assert from 'node:assert/strict'
import test from 'node:test'
import R from '@dimforge/rapier3d-compat'
import {createSignPhysics} from '../src/game/physics/sign.ts'
import {contacts,bearingMember} from '../src/game/city/structureRecord.ts'

test('实楼沿下一步扫过的列加载固定盒，跨列不重复，保留拆除和破口直到重建',async t=>{
  const wall={id:'wall',x:-8,y:2,z:0,width:6,height:4,depth:.2}
  const parts=[wall,{...wall,id:'gap',x:-12},{...wall,id:'gone',x:-15},{...wall,id:'far',x:30}]
  const sim=await createSignPhysics(parts,[],50,undefined,true)
  t.after(()=>sim.dispose())
  const count=()=>sim.world.colliders.len()
  const initial=count()
  sim.remove('gone')
  sim.replace('gap',[{...parts[1],width:1}])
  const still={x:0,y:0,z:0}
  sim.prepare(still,{...still,x:-960},.5)
  assert.equal(count(),initial+2)
  sim.prepare({...still,x:-10},still,5)
  assert.equal(count(),initial+2)
  const ids=[]
  sim.world.forEachCollider(c=>{
    const id=sim.fixedId(c.handle)
    if(id) ids.push(id)
    if(id==='gap') assert.equal(c.halfExtents().x,.5)
  })
  assert.deepEqual(ids.sort(),['gap','wall'])
  sim.restore(sim.snapshot(),new Set())
  assert.equal(count(),initial+3)
  sim.prepare({...still,x:25},still,2)
  assert.equal(count(),initial+4)
})

test('刚体快速路径与 World.step 逐步同姿态同接触，删除重建不丢对象，有关节时回退',async t=>{
  const fast=await createSignPhysics([],[],10)
  const ref=await createSignPhysics([],[],10)
  const events=new R.EventQueue(true)
  t.after(()=>{events.free();fast.dispose();ref.dispose()})
  const remaps=t.mock.method(fast.world,'mapNewSoftBodies')
  function spawn(w,y) {
    const body=w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0,y,0)
      .setAngvel({x:1,y:0,z:2}).setCcdEnabled(true))
    w.createCollider(R.ColliderDesc.cuboid(.5,.2,.4).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS),body)
    return body
  }
  const worlds=[fast.world,ref.world]
  const bodies=worlds.map(w=>spawn(w,3))
  let starts=0
  for(let i=0;i<180;i++) {
    if(i===90)worlds.forEach((w,k)=>{
      const old=bodies[k].collider(0)
      w.removeRigidBody(bodies[k])
      assert.equal(old.isValid(),false)
      bodies[k]=spawn(w,1)
    })
    const actual=[],expected=[]
    fast.step(undefined,true,(a,b)=>actual.push([a,b]))
    ref.world.step(events)
    events.drainCollisionEvents((a,b,start)=>{if(start)expected.push([a,b])})
    assert.deepEqual(actual,expected)
    starts+=actual.length
    for(const method of ['translation','rotation','linvel','angvel']) {
      assert.deepEqual(bodies[0][method](),bodies[1][method]())
    }
    assert.equal(fast.world.colliders.len(),ref.world.colliders.len())
    assert.equal(fast.world.getCollider(bodies[0].collider(0).handle).parent(),bodies[0])
  }
  assert(starts>=2)
  assert.equal(remaps.mock.callCount(),0)
  const zero={x:0,y:0,z:0}
  fast.world.createImpulseJoint(R.JointData.spherical(zero,zero),bodies[0],spawn(fast.world,2),true)
  fast.step(undefined,true)
  assert.equal(remaps.mock.callCount(),1)
})

test('紧凑筛选保持切面和安装间隙判据及原接触顺序',()=>{
  const parts=[]
  for(const gap of [-.01,0,.000001,.000002,.04,.040001,.040002]) {
    for(const role of ['column','trim'])for(const axis of ['x','y','z']) {
      parts.push({id:role+axis,role,x:0,y:0,z:0,width:1,height:1,depth:1,[axis]:1+gap})
    }
  }
  parts.push({id:'trimx',role:'trim',x:0,y:0,z:0,width:1,height:1,depth:1})
  parts.push({...parts.at(-1),id:'base',role:'slab'})
  const sorted=parts.toSorted((a,b)=>(a.y-a.height/2)-(b.y-b.height/2))
  const expected=[],actual=[]
  for(const [i,a] of sorted.entries())for(const b of sorted.slice(i+1)) {
    const overlap=['x','y','z'].map(axis=>1-Math.abs(a[axis]-b[axis]))
    if(b.y-.5>a.y+.5+.040001||Math.min(overlap[0],overlap[2])<-.040001)continue
    if((a.id===b.id||(bearingMember(a)&&bearingMember(b)))&&
      (Math.min(...overlap)<-1e-6||overlap.filter(v=>v>1e-6).length<2))continue
    expected.push([parts.indexOf(a),parts.indexOf(b)])
  }
  contacts(parts,(a,b)=>actual.push([parts.indexOf(a),parts.indexOf(b)]))
  assert.deepEqual(actual,expected)
})
