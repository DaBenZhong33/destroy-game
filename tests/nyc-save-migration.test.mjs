import assert from 'node:assert/strict'
import test from 'node:test'
import {Scene,Texture} from 'three/webgpu'
import legacy from './fixtures/nyc-127667-v211.json' with {type:'json'}
import {city as source} from '../scripts/nyc/sites.mjs'
import {sampleDistrict} from '../src/game/city/sample.ts'
import {sampleFacade} from '../src/game/city/sampleFacade.ts'
import {frontage} from '../src/game/world/frontage.ts'
import {Blocks} from '../src/game/assets/facadeGeometry.ts'
import {sampleScene} from '../src/game/city/types.ts'
import {collapse} from '../src/game/destruction/collapse.ts'
import {blueprint,WorldState} from '../src/game/world/state.ts'
import {createSignPhysics} from '../src/game/physics/sign.ts'
import {createRubble} from '../src/game/physics/rubble.ts'
import {readSnapshot} from '../src/game/persistence/snapshot.ts'

// 8c8af22 按 nyc-collapse 的 127667 两击路线各跑 60 步，按当时的采集格式保存。
test('实楼：拒绝旧布局；沿用历史结构损伤样例验证失托恢复不重复释放',async t=>{
  const key='b127667-v1',id='front/'+key,{city,plans}=sampleDistrict(source),layer=frontage()
  sampleFacade(new Blocks(),layer,city.buildings.find(b=>b.id===key),plans.get(key))
  const {fronts}=layer.finish(new Scene(),new Texture(),new Texture())
  const scene={buildings:[],curbs:[],sidewalks:[],layout:sampleScene},noop=()=>{}
  const world=new WorldState(blueprint(scene,[],fronts))
  const physics=await createSignPhysics(fronts,[],undefined,scene)
  t.after(()=>physics.dispose())
  const rubble=createRubble(world,physics.world,noop)
  const view={parts:new Map(fronts.map(p=>[p.id,p])),effects:{blocks:{emit:noop},reset:noop,burst:noop}}
  const game=collapse(world,view,{...physics,rubble,
    restore:pose=>physics.restore(pose,world.missing,world.remnants)})
  function restore(save) {
    const snapshot=readSnapshot(save,id=>view.parts.has(id),undefined,sampleScene)
    assert.ok(snapshot)
    game.restore(snapshot)
  }
  const original=structuredClone(legacy)
  assert.equal(readSnapshot(legacy,id=>view.parts.has(id),undefined,sampleScene),undefined)
  // 只将未改位的结构损伤作为新布局测试输入，不提供旧布局迁移。
  assert.equal(readSnapshot({...legacy,scene:sampleScene},id=>view.parts.has(id),undefined,sampleScene),undefined)
  const scenario={...structuredClone(legacy),scene:sampleScene,version:3}
  restore(scenario)
  const loose=[...world.debris].flatMap(d=>d.boxes)
  assert.equal(loose.length,9)
  assert.equal(world.debris.size,4)
  assert.equal(world.buildingLoads.get(id).failed.size,0)
  assert.equal(rubble.stable(),false)
  for(const [part,count] of [[19,1],[102,3],[142,4],[144,1]]) {
    const name=id+'/o/'+part
    assert.equal(loose.filter(p=>p.id===name).length,count)
    assert.ok(world.supports.retained.has(name))
    assert.ok(!world.surfaces.some(b=>b.id===name && loose.includes(b)))
  }
  for(let i=0;i<300;i++) {
    world.tick++
    physics.step(undefined,rubble.before(),rubble.contact)
    for(const hit of rubble.after()) game.crush(hit)
    game.step()
    if(i===29) assert.ok([...world.debris].some(d=>d.worldCenter.y<d.center.y-.5))
  }
  assert.deepEqual(legacy,original)
  assert.ok(rubble.stable())
  assert.equal(world.buildingLoads.get(id).failed.size,0)
  for(const b of loose) physics.world.intersectionsWithPoint(b,()=>assert.fail('原位碰撞残留：'+b.id))
  const current=JSON.parse(JSON.stringify({...scenario,rubble:rubble.save(),
    cuts:[...world.cuts].flatMap(([id,list])=>list.map(c=>({id,...c}))),
    retained:[...world.supports.retained].map(([id,boxes])=>({id,
      boxes:boxes.map(({x,y,z,width,height,depth})=>({x,y,z,width,height,depth}))}))}))
  assert.ok(current.rubble.length)
  restore(current)
  assert.equal(world.buildingLoads.get(id).failed.size,0)
  assert.ok(rubble.stable())
  assert.deepEqual(JSON.parse(JSON.stringify(rubble.save())),current.rubble)
})
