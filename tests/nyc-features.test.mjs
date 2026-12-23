import test from 'node:test'
import assert from 'node:assert/strict'
import {features,checkFeatures,featureReport} from '../scripts/nyc/features.mjs'
import {read} from '../scripts/nyc/io.mjs'

test('窗列：法定楼层次序、局部窗组、转角与整面缺失',()=>{
  assert.equal(featureReport(),read('docs/nyc/features.md').replaceAll('\r\n','\n'))
  const face=id=>features.find(f=>f.face===id)
  assert.deepEqual(face('28458/r').rows,[null,1,3,4,4])
  assert.equal(face('719052/o').escape,false)
  assert.equal(face('719052/r').escape,true)
  assert.equal(face('1158170/o').escape,null)
  assert.equal(face('788526/o').rows,null)
})

test('窗列：拒绝错层、未观测楼面的负判断与无效计数',()=>{
  const change=(id,fields)=>features.map(f=>f.face===id?{...f,...fields}:f)
  for(const fields of [{rows:[null,4]},{rows:[null,4,4,4,-1]},{shops:-1},{doors:1.2},{escape:0}])
    assert.throws(()=>checkFeatures(change('719052/o',fields)))
  assert.throws(()=>checkFeatures(change('788526/o',{escape:false})))
  assert.throws(()=>checkFeatures(change('788526/o',{shops:0})))
})
