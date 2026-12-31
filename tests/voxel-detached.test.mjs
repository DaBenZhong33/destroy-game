import assert from 'node:assert/strict'
import test from 'node:test'
import R from '@dimforge/rapier3d-compat'
import {pitch} from '../scripts/voxel/pitch.mjs'
import {defaults} from '../scripts/voxel/energy.mjs'
import {components} from '../scripts/voxel/grid.mjs'
import {damageParts,materialRule,samplePane} from '../scripts/voxel/detached.mjs'
import {drop,voxelShape} from '../scripts/voxel/drop.mjs'

test('样楼碎块保持凹口，两个朝向的薄玻璃按原格心和质量碰撞',async()=>{
  await R.init()
  const world=new R.World({x:0,y:-9.81,z:0})
  try{
    const group=[0,1,2].flatMap(x=>[0,1,2].filter(z=>x!==1||z===0).map(z=>({x,y:0,z})))
    const wall=world.createCollider(voxelShape(group,pitch))
    assert(wall.containsPoint({x:.05,y:.05,z:.15}))
    assert(!wall.containsPoint({x:.15,y:.05,z:.15}))
    for(const axis of ['x','z']){
      const cell={x:-113,y:162,z:47}
      const pane=world.createCollider(voxelShape([cell],pitch,axis))
      const center={x:-11.25,y:16.25,z:4.75}
      assert(Math.abs(pane.mass()-pitch**3)<1e-8)
      for(const sign of [-1,1]){
        assert(pane.containsPoint({...center,[axis]:center[axis]+sign*.011}))
        assert(!pane.containsPoint({...center,[axis]:center[axis]+sign*.013}))
      }
    }
  }finally{world.free()}
})

test('样楼体素碎块自然休眠后，撤去支撑继续下落，受撞再次运动',async()=>{
  await R.init()
  const world=new R.World({x:0,y:-9.81,z:0})
  try{
    world.createCollider(R.ColliderDesc.cuboid(3,.1,3).setTranslation(0,-.1,0))
    const support=world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0,.3,0))
    world.createCollider(R.ColliderDesc.cuboid(.5,.1,.5),support)
    const body=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0,.6,0))
    world.createCollider(voxelShape([{x:0,y:0,z:0}],pitch),body)
    const step=n=>{for(let i=0;i<n;i++)world.step()}
    step(240)
    assert(body.isDynamic()&&body.isSleeping()&&body.worldCom().y>.44)
    world.removeRigidBody(support)
    step(240)
    assert(body.isSleeping()&&Math.abs(body.worldCom().y-.05)<.005)
    const striker=world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(-.4,.05,.05).setLinvel(4,0,0))
    world.createCollider(R.ColliderDesc.cuboid(.05,.05,.05),striker)
    step(10)
    assert(!body.isSleeping()&&body.worldCom().x>.1)
  }finally{world.free()}
})

test('玻璃脱离后独立受损，不继承楼体冷却，也不在脱离时自动碎裂',()=>{
  const cells=samplePane()
  const opts={...defaults,threshold:45,cooldown:.5}
  const frame=materialRule([...cells,{material:'wood'}],opts)
  const rule=materialRule(cells,opts,frame)
  assert.equal(frame.glass,false)
  assert.equal(rule.cooldown,0)
  assert.equal(rule.threshold,2.4)
  const hit=speed=>damageParts(cells,pitch,[{x:0,y:0,z:pitch/2,speed}],opts,rule)
  assert.equal(damageParts(cells,pitch,[],opts,rule).length,1)
  assert.equal(hit(2).length,1)
  const shards=hit(4)
  assert.ok(shards.length>1)
  assert.ok(shards.every(group=>components(group).length===1))
  assert.deepEqual(new Set(shards.flat()),new Set(cells))
  assert.equal(shards.flat().length,cells.length)
})

test('小窗真实落地后独立分裂，低速和禁用损伤时保持完整',async()=>{
  const opts={...defaults,threshold:45,mutual:false,height:1}
  const pane=samplePane()
  assert.equal(pane.length,192)
  await assert.rejects(drop(pane,.2,opts),RangeError)
  const result=await drop(pane,pitch,opts)
  assert.equal(result.remaining,pane.length)
  assert.ok(result.count>1)
  assert.ok(result.breaks.every(b=>b.glass&&!b.mutual&&b.step>=result.impact.step))
  assert.equal(result.tracks[0].frames.length,result.impact.step)
  assert.ok(result.tracks.every(t=>t.axis==='z'))
  for(const override of [{height:.1},{damage:false},{glassThreshold:6}]){
    const control=await drop(pane,pitch,{...opts,...override})
    assert.equal(control.count,1)
    assert.equal(control.breaks.length,0)
  }
})

test('小窗过滤无效流形仍保留首撞、单格参与的互撞及仅撞地对照',async()=>{
  // P2 优化前同一 192 格窗、Rapier 0.21 的分裂和查询计数。
  for(const [height,mutual,count,splits,again,queries] of [
    [.1,true,1,0,0,31],[10,true,149,86,61,12030],[10,false,99,36,0,3355],
  ]){
    const attempts=[]
    const result=await drop(samplePane(),pitch,{...defaults,height,mutual},{end:m=>attempts.push(m)})
    assert.equal(attempts.length,1)
    const [meter]=attempts
    assert(meter.pairs>0&&meter.pairs<queries)
    assert(meter.bottom>=-pitch)
    assert(Math.abs(result.impact.speed-Math.sqrt(19.62*height))<.1)
    assert.equal(result.remaining,192)
    assert.equal(result.count,count)
    assert.equal(result.breaks.length,splits)
    assert.equal(result.breaks.filter(b=>b.mutual).length,again)
  }
})
