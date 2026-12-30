import assert from 'node:assert/strict'
import test from 'node:test'
import {pitch} from '../scripts/voxel/pitch.mjs'
import {defaults} from '../scripts/voxel/energy.mjs'
import {components} from '../scripts/voxel/grid.mjs'
import {damageParts,materialRule,samplePane} from '../scripts/voxel/detached.mjs'
import {drop} from '../scripts/voxel/drop.mjs'

test('玻璃脱离后独立受损，不继承楼体冷却，也不在脱离时自动碎裂',()=>{
  const cells=samplePane()
  const opts={...defaults,threshold:45,cooldown:.5}
  const frame=materialRule([...cells,{material:'wood'}],opts)
  const rule=materialRule(cells,opts,frame)
  assert.equal(frame.glass,false)
  assert.equal(rule.cooldown,0)
  assert.equal(rule.threshold,2.4)
  const hit=speed=>damageParts(cells,pitch,[{x:0,y:0,z:pitch/2,speed}],opts,rule)
  assert.equal(damageParts(cells,pitch,[],opts,rule).length,1)
  assert.equal(hit(2).length,1)
  const shards=hit(4)
  assert.ok(shards.length>1)
  assert.ok(shards.every(group=>components(group).length===1))
  assert.deepEqual(new Set(shards.flat()),new Set(cells))
  assert.equal(shards.flat().length,cells.length)
})

test('小窗真实落地后独立分裂，低速和禁用损伤时保持完整',async()=>{
  const opts={...defaults,threshold:45,mutual:false,height:1}
  const pane=samplePane()
  assert.equal(pane.length,192)
  await assert.rejects(drop(pane,.2,opts),RangeError)
  const result=await drop(pane,pitch,opts)
  assert.equal(result.remaining,pane.length)
  assert.ok(result.count>1)
  assert.ok(result.breaks.every(b=>b.glass&&!b.mutual&&b.step>=result.impact.step))
  assert.equal(result.tracks[0].frames.length,result.impact.step)
  assert.ok(result.tracks.every(t=>t.axis==='z'))
  for(const override of [{height:.1},{damage:false},{glassThreshold:6}]){
    const control=await drop(pane,pitch,{...opts,...override})
    assert.equal(control.count,1)
    assert.equal(control.breaks.length,0)
  }
})
