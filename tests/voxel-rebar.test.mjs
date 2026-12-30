import assert from 'node:assert/strict'
import test from 'node:test'
import {buildRebar,spallConcrete} from '../scripts/voxel/rebar.mjs'
import {sampleReinforcedConcrete} from '../scripts/voxel/materials.mjs'
import {pitch} from '../scripts/voxel/pitch.mjs'
import {defaults} from '../scripts/voxel/energy.mjs'
import {drop} from '../scripts/voxel/drop.mjs'

test('钢筋沿 10 厘米格连续，保留 20 厘米层距和 1 米间距',()=>{
  const bars=buildRebar(sampleReinforcedConcrete(),pitch)
  assert.equal(bars.length,32)
  for(let y=0;y<16;y+=2){
    const layer=bars.filter(b=>b.cells[0].y===y)
    assert.deepEqual(layer.filter(b=>b.axis==='x').map(b=>b.cells[0].z),[0])
    assert.deepEqual(layer.filter(b=>b.axis==='z').map(b=>b.cells[0].x),[-10,0,10])
  }
  for(const {axis,cells} of bars){
    assert.equal(cells.length,axis==='x'?24:4)
    for(const [i,c] of cells.entries())assert.equal(c[axis],cells[0][axis]+i)
  }
})

test('混凝土剥落保留格子，钢筋可暴露但不会自动丢失',()=>{
  const cells=sampleReinforcedConcrete()
  const result=spallConcrete(cells,pitch,[{x:0,y:.5,z:0,speed:30}],
    {threshold:9,rebarThreshold:40,sensitivity:.4})
  assert.ok(result.parts.length>1)
  assert.ok(result.exposed.length>0)
  assert.equal(result.broken.length,0)
  assert.equal(result.parts.flat().length,cells.length)
  assert.deepEqual(new Set(result.parts.flat()),new Set(cells))
  assert.ok(result.bars.every(b=>b.cells.length>1))
})

test('超过钢筋阈值才标记钢筋断裂',()=>{
  const result=spallConcrete(sampleReinforcedConcrete(),pitch,[{x:0,y:.5,z:0,speed:50}],
    {threshold:9,rebarThreshold:40,sensitivity:.4})
  assert.ok(result.broken.length>0)
  assert.ok(result.broken.every(id=>result.bars.some(b=>b.id===id&&b.broken)))
})

test('钢筋混凝土试件用统一格距剥落并记录暴露钢筋',async()=>{
  const cells=sampleReinforcedConcrete()
  const run=overrides=>drop(cells,pitch,{...defaults,kind:'rebarConcrete',...overrides})
  const result=await run()
  assert.equal(result.remaining,cells.length)
  assert.ok(result.count>1)
  assert.ok(result.breaks.some(b=>b.rebarExposed>0))
  assert.ok(result.breaks.every(b=>b.rebarBroken===0))
  assert.ok((await run({rebarThreshold:5})).breaks.some(b=>b.rebarBroken>0))
  assert.equal((await run({threshold:45})).count,1)
})
