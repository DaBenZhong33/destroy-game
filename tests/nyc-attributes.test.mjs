import test from 'node:test'
import assert from 'node:assert/strict'
import {attributes,attributeReport,link,bbl} from '../scripts/nyc/attributes.mjs'
import {json,read} from '../scripts/nyc/io.mjs'

test('地块关联：有效楼记录优先，区分一地两楼和单楼层数冲突',()=>{
  const rows=attributes()
  assert.equal(rows.length,20)
  assert.equal(new Set(rows.map(a=>a.billing)).size,19)
  assert(rows.every(r=>r.address && r.legal && r.physical===r.billing))
  assert.deepEqual(rows.filter(a=>a.count>1).map(a=>[a.key,a.floors.value,a.year.value]),[['464366',5,1910],['1158170',16,2018]])
  assert.deepEqual(rows.filter(a=>a.issues.includes('层数冲突')).map(a=>a.key),['93580','788526'])
  assert.equal(json('data/nyc/lpc.json').rows.length,0)
  assert.equal(read('docs/nyc/attributes.md').replaceAll('\r\n','\n'),attributeReport())
})

test('地块关联：不截断小数，不把物理地块误作计费地块，不复制多楼属性',()=>{
  const lot={bbl:'1004150067.00',yearbuilt:'1990',numbldgs:'2',numfloors:'5.5'}
  assert.equal(bbl(lot.bbl),'1004150067')
  for(const v of ['1004150067.001','1000000000','',undefined])assert.equal(bbl(v),null)
  const b={base_bbl:'1004150067',construction_year:'0',bin:'1005309'}
  assert.equal(link(b,[lot],[],[]).billing,null)
  b.mappluto_bbl='1004150067'
  assert.equal(link(b,[lot],[],[]).year.value,null)
  assert.equal(link(b,[lot],[],[]).floors.value,null)
  lot.numbldgs='1'
  assert.equal(link(b,[lot],[],[]).floors.value,5.5)
  assert.equal(link(b,[lot,lot],[],[]).floors.value,null)
})
