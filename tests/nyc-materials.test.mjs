import test from 'node:test'
import assert from 'node:assert/strict'
import {materials,checkMaterials,materialReport} from '../scripts/nyc/materials.mjs'
import {read,json} from '../scripts/nyc/io.mjs'

test('材质：每面证据来自已登记候选，允许玻璃缺色和有色未知材质',()=>{
  assert.equal(materialReport(),read('docs/nyc/materials.md').replaceAll('\r\n','\n'))
  const colors=json('data/nyc/colors.json')
  for(const face of ['1158170/o','464366/r']){
    const row=materials.find(m=>m.face===face)
    assert.equal(row.material,face==='1158170/o'?'玻璃':null)
    assert.equal(!!colors.find(c=>c.face===face).color,face!=='1158170/o')
  }
})

test('材质：拒绝越界证据、重复立面、存疑楼面或无置信度的猜测',()=>{
  const change=(face,fields)=>materials.map(r=>r.face===face?{...r,...fields}:r)
  for(const records of [change('330336/o',{photos:'AQ'}),change('330336/o',{face:'330336/r'}),
    change('15298/o',{material:'砖',confidence:'low'}),change('455579/o',{material:'石'})])
    assert.throws(()=>checkMaterials(records))
})
