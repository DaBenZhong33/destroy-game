import assert from 'node:assert/strict'
import {json} from './io.mjs'
import {sampleScene} from '../../src/game/city/types.ts'

const [before,after]=process.argv.slice(2).map(json)
const {versions}=json('checks/streetscape/report.json')
const scenarios={explore:'探索',rebuild:'周期重建',sustained:'持续拆除'}
const tables=[]
for(const [report,layout,version] of [[before,'orchard20-2','fixed'],[after,sampleScene,'sample']]){
  assert.equal(report.layout,layout)
  assert.equal(report.previewSha256,versions[version].sha256,'截图与性能不是同一版')
  assert.equal(report.version,before.version)
  assert.equal(report.diagnostic,false)
  assert.deepEqual([report.channel,report.viewport,report.seconds,report.warmup,report.rounds,report.runs.length],
    ['chrome','1280×720',60,2,3,9])
  const groups=Object.groupBy(report.runs,r=>r.scenario)
  for(const run of report.runs){
    const {readyMs,layout:id,...device}=run.info
    assert(id===layout && readyMs>0)
    const {readyMs:_,layout:__,...baseline}=before.runs[0].info
    assert.deepEqual(device,baseline)
    assert(device.quality==='low' && device.backend==='webgpu' && device.fallback==='false')
    assert.deepEqual(run.failures,[])
  }
  tables.push(Object.keys(scenarios).map(key=>{
    const group=groups[key]
    assert.deepEqual(group.map(r=>r.round),[1,2,3])
    return [group.map(r=>r.info.readyMs).sort((a,b)=>a-b)[1],
      group.reduce((sum,r)=>sum+r.avgFPS,0)/3, Math.max(...group.map(r=>r.p99ms)),
      Math.max(...group.map(r=>r.maxMs)),Math.max(...group.map(r=>r.jsHeapBytes.peak))/2**20]
  }))
}
console.log('| 路线 | 摆位 | 就绪中位 ms | 平均 FPS | 最差 P99 ms | 最长帧 ms | 堆峰 MiB |')
console.log('| --- | --- | ---: | ---: | ---: | ---: | ---: |')
for(const [i,name] of Object.values(scenarios).entries()){
  const [a,b]=tables.map(t=>t[i])
  for(const [label,row] of [['固定',a],['模板',b],['差值',b.map((n,j)=>n-a[j])]]){
    console.log('| '+[name,label,...row.map((n,j)=>n.toFixed(j===1?2:1))].join(' | ')+' |')
  }
}
