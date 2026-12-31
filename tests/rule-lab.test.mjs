import assert from 'node:assert/strict'
import {Session} from 'node:inspector/promises'
import test from 'node:test'
import {Vector3} from 'three/webgpu'
import {decodeGeometry,encodeGeometry} from '../src/game/app/frames.ts'
import {collapse} from '../src/game/destruction/collapse.ts'
import {occupancy} from '../src/game/engine/occupancy.ts'
import {createRubble} from '../src/game/physics/rubble.ts'
import {createSignPhysics} from '../src/game/physics/sign.ts'
import {ruleLab} from '../src/game/world/ruleLab.ts'
import {WorldState,blueprint} from '../src/game/world/state.ts'

const noop=()=>{}
const cells=boxes=>boxes.reduce((n,b)=>n+occupancy(b).count,0)
const all=world=>cells(world.surfaces)+[...world.debris].reduce((n,d)=>n+cells(d.boxes),0)

async function setup(t,rule) {
  const initial=ruleLab(rule)
  const world=new WorldState(initial)
  const {parts,city,yard}=initial
  const physics=await createSignPhysics(parts,[],yard.limit,city)
  t.after(()=>physics.dispose())
  const rubble=createRubble(world,physics.world,noop,noop,physics.fixedId)
  const effects={blocks:{emit:noop},reset:noop,burst:noop}
  const game=collapse(world,{parts:new Map(parts.map(p=>[p.id,p])),effects},{...physics,rubble,
    restore:()=>physics.restore(physics.snapshot(),world.missing,world.remnants)})
  game.restore()
  function strike(x,y=1.64,single=true,area=false) {
    const from=new Vector3(x,y,2.7)
    const ok=game.strike(from,new Vector3(0,0,-1),area,single)
    game.step()
    return ok
  }
  function run(steps) {
    for(let i=0;i<steps;i++) {
      world.tick++
      physics.step(undefined,rubble.before(),rubble.contact)
      for(const hit of rubble.after()) game.crush(hit)
      game.step()
    }
  }
  return {world,game,rubble,run,strike}
}

test('试架两种规则共用几何、材质与机位，场景外不开启实验记录',()=>{
  const trial=ruleLab(),legacy=ruleLab('legacy')
  assert.equal(trial.experiment,'teardown')
  assert.deepEqual(trial.parts,legacy.parts)
  assert.deepEqual(trial.yard,legacy.yard)
  assert(trial.parts.every(p=>p.grid.pitch===.1))
  assert.equal(trial.sections.length,0)
  assert.equal(legacy.sections.length,24)
  const normal=new WorldState(blueprint(trial.city,[],trial.parts))
  assert.equal(normal.cutLog,undefined)
  assert.equal(normal.buildingLoads.size,1)
})

test('连通试架逐击记录删格与原位脱离，细连接保留、复击不回填、重建清空',async t=>{
  const {world,game,strike,run}=await setup(t)
  const total=all(world)
  const log=world.cutLog
  assert.equal(world.buildingLoads.size,0)
  assert.equal(strike(0,.05),false)
  assert.equal(strike(0),false)
  assert.equal(log.length,0)
  assert(strike(-.9))
  assert.equal(strike(-.9),false)
  assert.equal(world.debris.size,0)
  assert.equal(log.length,1)
  assert.deepEqual(log[0].before,{voxels:total,fixed:total,components:1,bodies:1})
  assert.deepEqual(log[0].after,{voxels:total-1,fixed:total-1,components:1,bodies:1})
  assert.deepEqual(log[0].edits,[{id:'front/b0-v1/left/pin',before:5,after:4}])
  assert.deepEqual(log[0].detached,[])
  assert(strike(.9))
  assert.equal(world.debris.size,1)
  const [body]=world.debris
  const detached=cells(body.boxes)
  assert.equal(detached,1067)
  assert.deepEqual(log[1].before,log[0].after)
  assert.deepEqual(log[1].after,{voxels:total-2,fixed:total-2-detached,components:2,bodies:2})
  assert.deepEqual(log[1].detached,[{serial:body.serial,voxels:detached}])
  assert.equal(body.velocity.lengthSq()+body.spin.lengthSq(),0)
  assert(body.boxes.some(p=>p.role==='roof'))
  assert.equal(all(world),total-2)
  assert(strike(0,3.15))
  assert.equal(log[2].source,body.serial)
  assert.equal(log[2].removed,1)
  assert.deepEqual(log[2].shape.before,{voxels:1067,fixed:0,components:1,bodies:1})
  assert.deepEqual(log[2].shape.after,{voxels:1066,fixed:0,components:1,bodies:1})
  assert.deepEqual(log[2].detached,[])
  assert.equal(all(world),total-3)
  assert(strike(-.9,1.55))
  assert.equal(log[3].source,'fixed')
  assert.deepEqual(log[3].edits,[{id:'front/b0-v1/left/pin',before:2,after:1}])
  assert.equal(log[3].shape.before.voxels,1522)
  assert.equal(log[3].shape.after.voxels,1521)
  assert.equal(log[3].after.voxels,total-4)
  run(6)
  assert([...world.debris].every(d=>d.worldCenter.y<d.center.y))
  game.restore()
  assert.equal(all(world),total)
  assert.equal(world.debris.size+world.buildingLoads.size+world.supports.retained.size+log.length,0)
  assert(strike(.9))
  assert.equal(log[0].before.voxels,total)
})

test('共振跨多个原件只结算一次静态脱离，后续切削保持总格数守恒',async t=>{
  const {world,strike,run}=await setup(t)
  const total=all(world)
  assert(strike(-.9,1.64,false,true))
  assert.equal(world.cutLog.length,1)
  assert(world.cutLog[0].edits.length>1)
  assert(strike(.9,1.64,false,true))
  run(180)
  assert(world.debris.size>0)
  let remaining=total
  for(const row of world.cutLog) {
    assert.equal(row.before.voxels,remaining)
    assert(row.removed>0)
    assert.equal(row.removed,row.shape.before.voxels-row.shape.after.voxels)
    assert.equal(row.removed,row.edits.reduce((n,p)=>n+p.before-p.after,0))
    remaining-=row.removed
    assert.equal(row.after.voxels,remaining)
    assert.equal(row.before.fixed-row.after.fixed,row.source==='fixed'?
      row.removed+row.detached.reduce((n,d)=>n+d.voxels,0):0)
  }
  assert.equal(all(world),remaining)
})

test('物理线程合并多步仍逐次送达，暂停补帧不重复，重建不残留',async t=>{
  const {world,strike,game}=await setup(t)
  const view=new WorldState(structuredClone(world.blueprint),false)
  const decoder=decodeGeometry(view,new Map(view.blueprint.parts.map(p=>[p.id,p])))
  const encode=encodeGeometry(world)
  assert(strike(-.9))
  assert(strike(.9))
  decoder.apply(structuredClone(encode()),false)
  assert.deepEqual(view.cutLog,world.cutLog)
  assert.equal(view.cutLog.length,2)
  assert.equal(encode().records,undefined)
  assert(strike(0,3.15))
  const packet=structuredClone(encode())
  assert.equal(packet.records.length,1)
  decoder.apply(packet,false)
  decoder.apply(structuredClone(encodeGeometry(world)()),true)
  assert.deepEqual(view.cutLog,world.cutLog)
  assert.equal(view.cutLog.length,3)
  game.restore()
  view.reset(false)
  decoder.apply(structuredClone(encodeGeometry(world)()),true)
  assert.equal(view.cutLog.length+view.debris.size,0)
})

test('初始化、实击、撞击和重建均绕过旧规则，旧模式同靶实际触发承重、预分块和侧推',async t=>{
  const session=new Session()
  session.connect()
  t.after(()=>session.disconnect())
  await session.post('Profiler.enable')
  await session.post('Profiler.startPreciseCoverage',{callCount:true,detailed:false})
  const targets={
    'world/state':['rebuildLoads','updateLoad'],
    'destruction/structure':['connections','partition'],
    'destruction/assemblies':['traceBuilding','unanchored'],
    'destruction/bearing':['unsupported'],
    'destruction/buckling':['failure','section','upperWeight','fractureFrame','wallBays','recoil'],
    'destruction/collapse':['release','releaseGroup','dropAttachments','releaseInterior'],
    'destruction/mounts':['mounts'],
    'interior/support':['interiorSupport'],
    'physics/rubble':['cleave'],
  }
  async function record(rule) {
    await session.post('Profiler.takePreciseCoverage')
    const {world,strike,run,game,rubble}=await setup(t,rule)
    assert(strike(-.9))
    const first=world.cutLog[0]
    const pushed=[...world.debris].some(d=>d.velocity.x || d.velocity.z || d.spin.lengthSq())
    game.restore()
    assert(strike(-.9,1.64,false))
    if(rule==='teardown') assert(strike(.9,1.64,false))
    run(180)
    assert(rubble.stats.impacts>0,rule+' 未产生有效撞击')
    game.restore()
    const {result}=await session.post('Profiler.takePreciseCoverage')
    // V8 可省略未执行的函数，两个模式都必须实际采到求解和脱离。
    const count=(path,name)=>result.filter(s=>s.url.endsWith('/src/game/'+path+'.ts'))
      .flatMap(s=>s.functions).filter(f=>f.functionName===name).reduce((n,f)=>n+f.ranges[0].count,0)
    assert(count('physics/rubble','spawn')>0)
    assert(count('physics/rubble','split')>0)
    if(rule==='teardown') {
      assert(count('destruction/collapse','releaseConnected')>0)
      assert(count('engine/instance','unsupportedComponents')>0)
    }
    const calls={}
    for(const [path,names] of Object.entries(targets)) for(const name of names) calls[name]=count(path,name)
    return {first,pushed,calls}
  }
  const trial=await record('teardown'),legacy=await record('legacy')
  await session.post('Profiler.stopPreciseCoverage')
  for(const [name,count] of Object.entries(trial.calls)) assert.equal(count,0,name)
  for(const name of ['rebuildLoads','updateLoad','traceBuilding','releaseGroup','failure','section','upperWeight',
    'fractureFrame','wallBays','recoil']) assert(legacy.calls[name]>0,name)
  assert.equal(trial.pushed,false)
  assert.equal(legacy.pushed,true)
  assert.deepEqual(trial.first.edits,legacy.first.edits)
  assert.equal(trial.first.detached.length,0)
  assert(legacy.first.detached.length>1)
  t.diagnostic(JSON.stringify({legacy:legacy.calls,first:legacy.first}))
})
