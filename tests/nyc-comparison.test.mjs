import assert from 'node:assert/strict'
import test from 'node:test'
import {comparison,comparisonTable} from '../scripts/nyc/comparison.mjs'
import {json,read} from '../scripts/nyc/io.mjs'
import {summary} from '../scripts/nyc/colors.mjs'

const buildings=comparison(),faces=buildings.flatMap(b=>b.faces)
const count=fn=>[faces.filter(fn).length,buildings.filter(b=>b.faces.some(fn)).length,
  buildings.filter(b=>b.faces.every(fn)).length]

test('实楼对照：固定楼号与主视角，转角两面和缺证据楼都计入覆盖分母',()=>{
  assert.deepEqual(buildings.map(b=>b.key),json('data/nyc/sites.json').map(s=>s.key))
  assert.equal(buildings.length,20)
  assert.equal(buildings.filter(b=>b.faces.length===2).length,4)
  assert.equal(new Set(faces.map(f=>f.face)).size,24)
  assert.equal(faces.length,24)
  assert.deepEqual(faces.map(f=>[f.face,f.photo]),json('data/nyc/colors.json').slice(0,24).map(f=>[f.face,f.photo]))
  assert.deepEqual(count(f=>f.match==='可辨'),[21,17,17])
  assert.deepEqual(count(f=>f.material!==null),[17,13,13])
  assert.deepEqual(count(f=>f.escape!==null),[19,16,15])
  assert.deepEqual(count(f=>f.seenDoors!==null && f.seenShops!==null),[2,2,1])
})

test('实楼对照：缺色、无参考和超差分开，参考区跨楼不删点、不改分',()=>{
  assert.deepEqual(count(f=>!!f.color),[20,16,16])
  assert.deepEqual(count(f=>!!f.ref),[14,11,10])
  assert.deepEqual(count(f=>f.status==='范围内'),[9,7,5])
  assert.deepEqual(faces.filter(f=>f.status==='超差').map(f=>f.face),['175067/o','93580/r','731963/r','382407/o','122442/r'])
  assert.equal(faces.filter(f=>f.status==='无参考').length,6)
  assert.deepEqual(faces.filter(f=>!f.color).map(f=>f.base),['#526574','#948c80','#948c80','#948c80'])
  for(const f of faces) {
    if(!f.ref)assert.equal(f.diff,null)
    assert.equal(f.status==='模板',f.color===null)
    assert.equal(f.base,f.color??(f.material==='玻璃'?'#526574':'#948c80'))
  }
  const mixed=faces.filter(f=>f.refHits && Object.keys(f.refHits).some(key=>key!==f.face))
  assert.deepEqual(mixed.map(f=>f.refHits),[{'330336/r':123,'28458/r':75}])
  assert.deepEqual(summary(faces.filter(f=>f.group==='校准')),[4,4,'0.0228','0.0394','0.0394'])
  assert.deepEqual(summary(faces.filter(f=>f.group==='留验')),[10,5,'0.0390','0.2448','0.2515'])
})

test('实楼对照：窗列按层汇总，未知不记零，长墙与凹槽不重复计数',()=>{
  assert.deepEqual(count(f=>f.seen.some(v=>v!==null)),[8,8,5])
  assert.equal(faces.flatMap(f=>f.rows).length,119)
  assert.equal(faces.flatMap(f=>f.seen).filter(n=>n!==null).length,32)
  for(const {legal,faces} of buildings)for(const f of faces) {
    assert.equal(f.rows.length,legal-1)
    assert.equal(f.seen.length,f.rows.length)
    f.seen.forEach((n,i)=>{if(n!==null)assert.equal(n,f.rows[i],f.face)})
    if(f.seenDoors!==null)assert.equal(f.seenDoors,f.doors)
  }
  assert.deepEqual(faces.find(f=>f.face==='175067/o').rows,[12,12,12,12,12])
  assert.equal(faces.reduce((n,f)=>n+f.doors,0),33)
})

test('实楼对照：报告逐行复现，漏写转角、错楼或负工时拒绝入表',()=>{
  const notes=json('data/nyc/review.json')
  const table=comparisonTable(buildings,notes)
  assert.equal(table.split('\n').length,22)
  assert(read('docs/nyc/acceptance.md').replaceAll('\r\n','\n').includes(table))
  assert.deepEqual(notes.filter(n=>n.assessment==='B 候选').map(n=>n.key),
    buildings.filter(b=>b.faces.every(f=>f.status==='范围内' && f.material && f.seen.every(n=>n!==null))).map(b=>b.key))
  assert.throws(()=>comparisonTable(buildings,notes.slice(1)))
  const bad=structuredClone(notes)
  bad[0].minutes=-1
  assert.throws(()=>comparisonTable(buildings,bad))
  bad[0].minutes=null
  delete bad[0].views.r
  assert.throws(()=>comparisonTable(buildings,bad))
})
