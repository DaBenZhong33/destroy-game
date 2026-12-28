import test from 'node:test'
import assert from 'node:assert/strict'
import {assess,read} from '../scripts/nyc/load-report.mjs'

const baseline=load=>read('docs/nyc/loads/before',load,1)

test('九轮基线可从逐帧和逐步记录独立复算',()=>{
  for(const load of ['single','serial','overlap'])for(let round=1;round<=3;round++) {
    const data=read('docs/nyc/loads/before',load,round)
    assert.equal(data.load,load)
    assert.equal(data.round,round)
    const row=assess(data)
    assert(row.avgFPS>0&&row.physicsMean>0&&row.peak>0)
  }
})

test('不能用先后落地、未击中或未停稳替代同时坍塌',()=>{
  const data=baseline('overlap')
  assert(assess(data).overlapSteps>0)
  assert.throws(()=>assess({...data,final:{...data.final,stable:false}}))
  assert.throws(()=>assess({...data,hits:data.hits.slice(1)}))
  for(const step of data.steps)step.roofs[1]=3
  assert.throws(()=>assess(data),/同步运动/)
})

test('连续路线禁止清场，帧耗不提前取整',()=>{
  const data=baseline('serial')
  data.steps[data.starts[1]].roofs[0]=null
  assert.throws(()=>assess(data),/残骸丢失/)
  const slow=baseline('single')
  for(const frame of slow.frames)frame.ms=66.70001
  slow.frames[0].ms=500.0001
  assert.deepEqual(assess(slow).failures,['avgFPS','p99ms','maxMs'])
})
