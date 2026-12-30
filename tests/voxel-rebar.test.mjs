import assert from 'node:assert/strict'
import test from 'node:test'
import {buildRebar,spallConcrete} from '../scripts/voxel/rebar.mjs'
import {sampleReinforcedConcrete} from '../scripts/voxel/materials.mjs'

function slab(){
  return Array.from({length:12*8*2},(_,i)=>({
    x:i%12-6,y:Math.floor(i/24),z:Math.floor(i/12)%2-1,
    material:'concrete',role:'slab',color:0xaaaaaa
  }))
}

test('钢筋沿统一体素格生成连续线段',()=>{
  const cells=slab()
  const bars=buildRebar(cells,.2)
  assert.ok(bars.length>0)
  assert.ok(bars.every(b=>b.cells.length>1&&['x','z'].includes(b.axis)))
  assert.equal(new Set(bars.flatMap(b=>b.cells)).size<=cells.length,true)
})

test('混凝土剥落保留格子，钢筋可暴露但不会自动丢失',()=>{
  const cells=slab()
  const result=spallConcrete(cells,.2,[{x:0,y:.5,z:0,speed:30}],
    {threshold:9,rebarThreshold:40,sensitivity:.4})
  assert.ok(result.parts.length>1)
  assert.ok(result.exposed.length>0)
  assert.equal(result.broken.length,0)
  assert.equal(result.parts.flat().length,cells.length)
  assert.deepEqual(new Set(result.parts.flat()),new Set(cells))
  assert.ok(result.bars.every(b=>b.cells.length>1))
})

test('超过钢筋阈值才标记钢筋断裂',()=>{
  const result=spallConcrete(slab(),.2,[{x:0,y:.5,z:0,speed:50}],
    {threshold:9,rebarThreshold:40,sensitivity:.4})
  assert.ok(result.broken.length>0)
  assert.ok(result.broken.every(id=>result.bars.some(b=>b.id===id&&b.broken)))
})

test('钢筋混凝土试件用统一格距剥落并记录暴露钢筋',async()=>{
  const cells=sampleReinforcedConcrete()
  const result=await import('../scripts/voxel/drop.mjs').then(({drop})=>
    drop(cells,.2,{height:10,threshold:7,rebarThreshold:24,sensitivity:.4,budget:45,
      zones:8,cooldown:.2,resistance:1,damage:true,rebar:true,kind:'rebarConcrete'}))
  assert.equal(result.remaining,cells.length)
  assert.ok(result.count>1)
  assert.ok(result.breaks.some(b=>b.rebarExposed>0))
})
