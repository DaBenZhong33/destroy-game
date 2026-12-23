import test from 'node:test'
import assert from 'node:assert/strict'
import {buildArchive,corrected,serialize,scene} from '../scripts/nyc/archive.mjs'
import {json,read} from '../scripts/nyc/io.mjs'
import {photos} from '../scripts/nyc/photos.mjs'

test('样本档案：二十栋二十四面与冻结版字节一致，来源表和图号可查',()=>{
  const first=buildArchive(),second=buildArchive()
  assert.equal(serialize(first),serialize(second))
  assert.equal(serialize(first),read('data/nyc/archive.json').replaceAll('\r\n','\n'))
  assert.deepEqual(first,json('data/nyc/archive.json'))
  assert.equal(first.buildings.length,20)
  assert.equal(first.buildings.flatMap(b=>b.faces).length,24)
  for(const src of Object.values(first.sources))assert(json(src.ref))
  for(const b of first.buildings)for(const f of b.faces) {
    for(const field of ['color','material','rows','doors','shops','escape']) {
      const o=f[field]
      if(o.method==='image')assert(o.photos && [...o.photos].every(tag=>photos[tag]))
      if(o.method==='unknown')assert(o.note && o.value===null)
    }
    if(f.rows.value)assert.equal(f.rows.value.length,b.floors.value)
  }
})

const raw=buildArchive({scene,changes:[]})
const face=a=>a.buildings.find(b=>b.id==='b719052-v1').faces.find(f=>f.id==='o')
const change={building:'b719052-v1',face:'o',field:'color',expected:face(raw).color.value,value:'#123456',
  confidence:'medium',ref:'模拟复核记录',reason:'合成测试，非真实意见'}

test('样本档案：重跑保留独立修正、未知判定和原始证据',()=>{
  const patch={scene,changes:[change,{...change,field:'escape',expected:false,value:null,confidence:'none'}]}
  const saved=structuredClone(patch)
  const fixed=corrected(raw,patch)
  assert.deepEqual(fixed,buildArchive(patch))
  assert.deepEqual(patch,saved)
  assert.equal(face(fixed).color.method,'manual')
  assert.equal(face(fixed).color.value,change.value)
  assert.deepEqual(face(fixed).color.previous,face(raw).color)
  assert.equal(face(raw).color.method,'image')
  assert.equal(face(fixed).escape.value,null)
  assert.equal(face(fixed).escape.previous.value,false)
  assert.throws(()=>corrected(fixed,patch))
})

test('样本档案：拒绝不兼容版本、原值变化、错层、重复及缺依据修正',()=>{
  for(const fields of [{face:'o2'},{building:'b719052-v2'},{expected:'#111111'},{value:'红色'},
    {reason:''},{ref:''},{confidence:'none'},{field:'edges'},{field:'rows',expected:face(raw).rows.value,value:[1]}])
    assert.throws(()=>corrected(raw,{scene,changes:[{...change,...fields}]}))
  assert.throws(()=>corrected(raw,{scene:'orchard-1',changes:[]}))
  assert.throws(()=>corrected(raw,{scene,changes:[change,change]}))
})
