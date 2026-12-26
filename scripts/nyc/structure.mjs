import assert from 'node:assert/strict'
import {Scene,Texture} from 'three/webgpu'
import {city as source} from './sites.mjs'
import {write,read} from './io.mjs'
import {sampleDistrict} from '../../src/game/city/sample.ts'
import {sampleFacade} from '../../src/game/city/sampleFacade.ts'
import {structureRecord} from '../../src/game/city/structureRecord.ts'
import {Blocks} from '../../src/game/assets/facadeGeometry.ts'
import {frontage} from '../../src/game/world/frontage.ts'
import {assemblies,bedrock} from '../../src/game/destruction/assemblies.ts'
import {areaCut,carve,chiselCut} from '../../src/game/destruction/fracture.ts'
import {blueprint,WorldState} from '../../src/game/world/state.ts'

const target='data/nyc/structure.json'
const {city,plans}=sampleDistrict(source), layer=frontage()
for(const b of city.buildings) if(plans.has(b.id)) sampleFacade(new Blocks(),layer,b,plans.get(b.id))
const {fronts}=layer.finish(new Scene(),new Texture(),new Texture())
const groups=assemblies(fronts),world=new WorldState(blueprint(city,[],fronts))
assert.equal(groups.size,20)

function inspect([key,parts]) {
  const b=city.buildings.find(b=>'front/'+b.id===key)
  const {members,...record}=structureRecord(b,plans.get(b.id),parts)
  const short=p=>p.id.slice(key.length+1)
  const indices=new Map(members.map((p,i)=>[p.id,i]))
  const pane=parts.find(p=>p.role==='window' && p.material==='glass')
  const column=parts.find(p=>p.role==='column')
  const roof=parts.find(p=>p.role==='roof')
  const pad=parts.filter(p=>p.role==='foundation')
  const original=world.buildingLoads.get(key)
  const adjacent=[...world.buildingLoads].filter(([id])=>id!==key)
  function path(state,part) {
    if (!state.parent.has(part)) return []
    const route=[]
    for(let p=part;p;p=state.parent.get(p)) {
      assert(route.length<state.parent.size)
      assert(p.id.startsWith(key+'/'))
      route.push(short(p))
      if (!state.parent.get(p)) {
        assert.equal(p.role,'foundation')
        assert(Math.abs(p.y-p.height/2-bedrock)<1e-6)
      }
    }
    return route
  }
  function result(state,expected) {
    const actual=new Set([...state.failed].map(short))
    assert.deepEqual(actual,new Set(expected),key)
    const roofPath=path(state,roof)
    assert.equal(roofPath.length===0,actual.has(short(roof)))
    return {expected:expected.length,actual:actual.size,failedBoxes:state.failed.size,roofPath}
  }
  const initial=result(original,[])
  const parent=new Map()
  for(const [p,q] of original.parent) {
    if(!parent.has(p.id)) parent.set(p.id,q?indices.get(q.id):null)
  }
  assert.equal(parent.size,members.length)
  const inventory=members.map(p=>[short(p),p.level,p.role,p.material,parent.get(p.id)])
  function cut(p,list) {
    const boxes=carve(p,list)
    world.cuts.set(p.id,list)
    world.remnants.set(p.id,boxes)
    if(!boxes.length) world.missing.add(p.id)
    return boxes
  }
  const update=()=>world.updateLoad(key,parts)
  const glass=cut(pane,[chiselCut(pane,pane,{x:0,y:0,z:1},true)])
  const volume=p=>p.width*p.height*p.depth
  assert(glass.length && glass.reduce((v,p)=>v+volume(p),0)<volume(pane))
  const windowDamage={target:short(pane),...result(update(),[])}
  const pieces=cut(column,[areaCut(column,column)])
  const localState=update(), lower=pieces.find(p=>p.y<column.y),upper=pieces.filter(p=>p.y>column.y)
  assert(upper.length && upper.every(p=>localState.failed.has(p)))
  assert(lower && path(localState,lower).length)
  const local={target:short(column),before:path(original,column),lower:path(localState,lower),
    upper:path(localState,upper[0]),...result(localState,[short(column)])}

  // 只切本栋基础，不直接移除楼板、柱或上层；街面实击另测。
  for(const p of pad) {
    const nx=Math.ceil(p.width/.6),nz=Math.ceil(p.depth/.6),cuts=[]
    for(let i=0;i<nx;i++) for(let j=0;j<nz;j++) cuts.push(areaCut(p,{
      x:p.x+p.width*((i+.5)/nx-.5),y:p.y,z:p.z+p.depth*((j+.5)/nz-.5)}))
    assert.equal(cut(p,cuts).length,0,p.id)
  }
  const fallen=update()
  assert.equal(fallen.parent.size,0)
  const total={removedFoundations:pad.length,...result(fallen,parts.filter(p=>p.role!=='foundation').map(short))}
  for(const [id,before] of adjacent) {
    assert.equal(world.buildingLoads.get(id),before)
    assert.equal(before.failed.size,0)
  }
  world.reset()
  const rebuilt=world.buildingLoads.get(key)
  assert.equal(world.missing.size+world.cuts.size+world.remnants.size,0)
  assert.equal(rebuilt.parent.size,original.parent.size)
  for(const [box,support] of original.parent) assert.equal(rebuilt.parent.get(box),support)
  const reset=result(rebuilt,[])
  return {...record,initial,windowDamage,local,total,reset,inventory}
}

export function verifyStructure(writeReport=false) {
  const records=[...groups].map(inspect)
  const data='[\n'+records.map(r=>JSON.stringify(r)).join(',\n')+'\n]\n'
  if(writeReport) write(target,data)
  else assert(read(target)===data,'逐栋档案已变化，请核查后重新生成')
  return records
}

if(import.meta.main) {
  for(const r of verifyStructure(process.argv.includes('--write'))) {
    console.log(r.id,r.inventory.length,[r.initial,r.windowDamage,r.local,r.total,r.reset]
      .map(s=>s.expected+'/'+s.actual).join(' '))
  }
}
