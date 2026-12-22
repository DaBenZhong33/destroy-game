import test from 'node:test'
import assert from 'node:assert/strict'
import {json,read} from '../scripts/nyc/io.mjs'
import {register,city,sitesReport} from '../scripts/nyc/sites.mjs'
import {district} from '../src/game/city/district.ts'

const sites=json('data/nyc/sites.json')
const source=json('data/nyc/buildings.json')

test('固定样本：二十栋独立实楼、四个转角，名单与照片、源表顺序无关',()=>{
  assert.deepEqual(register(city,{...source,rows:source.rows.toReversed()}),sites)
  assert.equal(new Set(sites.map(b=>b.id)).size,20)
  assert.equal(sites.filter(b=>b.faces.o && b.faces.r).length,4)
  assert.equal(sitesReport(sites,city,source),read('docs/nyc/sites.md').replaceAll('\r\n','\n'))
  assert(sites.some(b=>b.key==='719052') && !sites.some(b=>b.key==='120'))
  assert.equal(district(city).buildings.find(b=>b.id==='120').height,7.75)
  assert(!district(city).buildings.some(b=>b.id==='719052'))
})

test('固定样本：重复及占位 BIN、非楼要素和复合面均需复核',()=>{
  for (const bad of [{bin:'1000000'},{bin:source.rows[1].bin},{feature_code:'1003'},{the_geom:{type:'MultiPolygon',coordinates:[[],[]]}}]){
    const copy=structuredClone(source)
    Object.assign(copy.rows[0],bad)
    assert.throws(()=>register(city,copy))
  }
})
