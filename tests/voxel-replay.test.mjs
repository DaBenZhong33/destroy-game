import test from 'node:test'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
import {matchesPreset,packReplay,preset,readReplay} from '../scripts/voxel/replay.mjs'

test('只有完整匹配默认楼体参数才能使用内置回放',()=>{
  assert.ok(matchesPreset({...preset}))
  for(const [key,value] of Object.entries(preset)){
    const other=typeof value==='boolean'?!value:typeof value==='number'?value+1:'glass'
    assert.equal(matchesPreset({...preset,[key]:other}),false,key)
  }
})

test('离线回放还原轨迹、原格引用与碎片次序',async()=>{
  const cells=[0,1,2].map(x=>({x,y:2,z:-1,color:0x123456,material:'concrete',role:'wall'}))
  const frames=[[0,1.125,-1,0,0,0,1]]
  const original={tracks:[{cells,step:0,frames},{cells:[cells[2],cells[0]],step:1,frames}],breaks:[{step:1}]}
  const data=gzipSync(JSON.stringify(packReplay(cells,original))).toString('base64')
  const restored=await readReplay(data)
  assert.deepEqual(restored.replay,original)
  assert.equal(restored.replay.tracks[0].cells,restored.cells)
  assert.equal(restored.replay.tracks[1].cells[0],restored.cells[2])
})
