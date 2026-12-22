import test from 'node:test'
import assert from 'node:assert/strict'
import {datum,unknown,validateArchive} from '../scripts/nyc/contract.mjs'

function example() {
  const missing = unknown('邻楼遮挡')
  const face = {id:'o', piece:'p1', edges:[3], bearing:69,
    color:datum('#994c30','photo','medium','image'),material:missing,rows:datum([null,3,3],'photo','medium','manual'),
    doors:missing,shops:missing,escape:datum(false,'photo','medium','manual')}
  return {schema:1,scene:'orchard20-2',sources:{
    survey:{version:'1',ref:'虚构测绘记录'},photo:{version:'1',ref:'虚构街景'}
  },buildings:[{
    id:'b123-v2',replaces:'b123-v1',pieces:[{id:'p1',source:'survey',key:'567',polygon:0}],
    height:datum(10.2,'survey','high','measured'),year:unknown('年代未核实'),floors:datum(3,'survey','low','template'),
    faces:[face,{...face,id:'r',edges:[0],bearing:339,color:missing,rows:missing,escape:missing}]
  }]}
}

test('实楼档案：原址重建保留历史指向，转角两面各自保留未知', () => {
  const doc = example()
  validateArchive(doc)
  assert.equal(doc.buildings[0].faces[1].color.value, null)
  const b=doc.buildings[0]
  b.height=unknown('源表为零，暂停生成')
  validateArchive(doc)
})

test('实楼档案：拒绝串场景、伪实测、无依据的观测、重复面与重建冲突', () => {
  for (const change of [
    (b,f,d) => d.scene='orchard-1', b => b.height.value=0, b => b.year.value=1900,
    b => b.floors.confidence='high', (b,f) => f.color.source='无此照片', (b,f) => f.color.value='#abc',
    (b,f) => f.piece='p2', (b,f) => f.id='r', (b,f) => f.edges=[0], b => b.replaces=b.id,
    (b,f,d) => d.buildings.push({...b,id:'b456-v1'}),
    (b,f,d) => d.buildings.push({...b,id:b.replaces,replaces:undefined,pieces:[{...b.pieces[0],key:'890'}]}),
  ]) {
    const doc=example(), b=doc.buildings[0]
    change(b,b.faces[0],doc)
    assert.throws(()=>validateArchive(doc))
  }
})
