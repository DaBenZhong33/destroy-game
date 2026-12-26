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
