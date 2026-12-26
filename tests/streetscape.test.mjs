import assert from 'node:assert/strict'
import test from 'node:test'
import {city as source} from '../scripts/nyc/sites.mjs'
import {sampleDistrict} from '../src/game/city/sample.ts'
import {sides,streetSegments,streetSection,streetPoint} from '../src/game/city/streetSegments.ts'
import {prepare} from '../src/game/gameplay/walk.ts'

const {city,plans}=sampleDistrict(source), segments=streetSegments(plans)
const sidewalks=city.sidewalks.map(prepare)

test('街景分类：四段八侧仅取样本 24 面，路宽和可摆带跟随原始路缘',()=>{
  assert.deepEqual(segments.map(s=>s.id),['o-','o+','r-','r+'])
  assert.equal(new Set(segments.flatMap(s=>s.frontage.map(f=>f.face))).size,24)
  for(const s of segments) for(const side of sides) {
    assert.equal(s.grade,'B')
    assert.equal(s.use,'shops')
    assert.equal(streetSection(city,s,side,10),undefined)
    assert.equal(streetSection(city,s,side,54),undefined)
    assert.equal(streetSection({...city,curbs:[]},s,side,12),undefined)
    const first=streetSection(city,s,side,12)
    assert(first.width>7 && first.width<8)
    assert.notEqual(first.curb,streetSection(city,s,side,20).curb)
    for(let d=12;d<54;d++) {
      const section=streetSection(city,s,side,d)
      if(!section)continue
      const inside=offset=>sidewalks.some(fn=>fn(...streetPoint(s,d,side*(section.curb+offset)),0))
      assert(inside(.6) && !inside(-.6),s.id+':'+side+':'+d)
    }
  }
})

import {exampleOverrides} from '../src/game/city/streetLayout.ts'

test('定制：街段替换与优先点位跨重算保留，冲突拒绝，其他段不漂移',()=>{
  const generate=rules=>streetLayout(city,segments,fronts,structuredClone(rules))
  const demo=generate(exampleOverrides)
  assert.deepEqual(demo,generate(exampleOverrides))
  assert.deepEqual(layout,generate({}))
  assert(demo.some(p=>p.kind==='mailbox' && p.segment==='r-'))
  const east=p=>p.segment.endsWith('+')
  assert.deepEqual(demo.filter(east),layout.filter(east))
  const pin=demo.find(p=>p.id==='pole:o-:pin:heritage')
  assert.equal(pin.z,-20.5)
  assert.equal(pin.yaw,Math.PI/2)
  assert.equal(pin.color,0xa83923)
  assert(!demo.some(q=>q!==pin && Math.hypot(q.x-pin.x,q.z-pin.z)<1.5))
  const point=exampleOverrides['o-']
  for(const pins of [[...point.pins,...point.pins],[{...point.pins[0],distance:8}],[{...point.pins[0],distance:20}]]){
    assert.throws(()=>generate({'o-':{...point,pins}}),/无效街景指定点/)
  }
})

import {candidates,templates} from '../src/game/city/streetTemplates.ts'

test('街景模板：同段切换、跨段复用、窄路限停，互不修改',()=>{
  const runs=segments.map(s=>candidates(city,s))
  for(const [i,s] of segments.entries()){
    const home=candidates(city,{...s,use:'residential'})
    assert.notDeepEqual(home,runs[i])
    assert.deepEqual(candidates(city,s,templates.shops),runs[i])
    assert(home.every(c=>c.kind!=='bin'))
    assert(runs[i].some(c=>c.kind==='car'))
    assert(runs[i].every(c=>c.segment===s.id && c.scale>=.88 && c.scale<=1.06))
  }
  assert.deepEqual(new Set(runs.flat().map(c=>c.kind)),new Set(['pole','tree','hydrant','bin','car']))
  assert(!runs[2].some(c=>c.kind==='car' && c.side>0))
  assert.notDeepEqual(runs[0].map(c=>c.kind),runs[1].map(c=>c.kind))
})

import {Scene,Texture} from 'three/webgpu'
import {sampleFacade} from '../src/game/city/sampleFacade.ts'
import {Blocks} from '../src/game/assets/facadeGeometry.ts'
import {frontage} from '../src/game/world/frontage.ts'
import {footprint,shopDoors,streetLayout} from '../src/game/city/streetLayout.ts'

const fixed=new Blocks(),layer=frontage()
for(const b of city.buildings) if(plans.has(b.id))sampleFacade(fixed,layer,b,plans.get(b.id))
const {fronts}=layer.finish(new Scene(),new Texture(),new Texture())
const layout=streetLayout(city,segments,fronts)

test('街景落位：整段重算与乱序按槽一致，保留门前、过街线与步行带',()=>{
  assert.equal(shopDoors(fronts).length,[...plans.values()].flatMap(p=>p.fronts).reduce((n,f)=>n+f.doors,0))
  assert.deepEqual(streetLayout(city,segments,fronts),layout)
  assert.equal(new Set(layout.map(p=>p.id)).size,layout.length)
  assert.deepEqual(new Set(layout.map(p=>p.kind)),new Set(['pole','tree','hydrant','bin','car']))
  const reversed=streetLayout(city,[...segments].reverse(),fronts)
  for(const p of layout){
    assert.deepEqual(reversed.find(q=>q.id===p.id),p)
    const s=segments.find(s=>s.id===p.segment),half=footprint[p.kind]
    assert(p.distance-half>=12)
    for(const q of layout)if(q!==p && q.side===p.side && q.segment===p.segment && (p.kind==='car')===(q.kind==='car')){
      assert(Math.abs(p.distance-q.distance)>=half+footprint[q.kind])
    }
    if(p.kind==='car'){
      assert(!layout.some(q=>q.segment===p.segment && q.side===p.side && q.kind==='hydrant' &&
        Math.abs(p.distance-q.distance)<half+1))
      continue
    }
    const edge=streetSection(city,s,p.side,p.distance)
    assert(Math.abs(s.alongX?p.z:p.x)+half<=edge.curb+1.35)
    for(const door of shopDoors(fronts)) {
      if(Math.sign(s.alongX?door.z:door.x)!==p.side)continue
      const gap=s.alongX?Math.abs(p.x-door.x)-door.width/2:Math.abs(p.z-door.z)-door.depth/2
      assert(gap>=half+.35,p.id)
    }
  }
})
