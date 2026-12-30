import assert from 'node:assert/strict'
import test from 'node:test'
import {defaults,erode,regions} from '../scripts/voxel/energy.mjs'
import {pitch} from '../scripts/voxel/pitch.mjs'
import {bridge,fracture} from '../scripts/voxel/fracture.mjs'

const point={x:.5,y:.5,z:.5,speed:7.14}

test('配筋只桥接连续同向结构，近处强撞可以断开',()=>{
  const slab=x=>({x,y:0,z:0,material:'concrete',role:'slab'})
  const count=(b,speed=10)=>bridge([[slab(0)],[b]],pitch,[{...point,speed}],defaults).length
  assert.equal(count(slab(1)),1)
  assert.equal(count(slab(2)),2)
  assert.equal(count({...slab(1),material:'wood'}),2)
  assert.equal(count({...slab(0),y:1}),2)
  assert.equal(count(slab(1),35),2)
})
const cells=['glass','concrete','metal'].map((material,z)=>({x:24,y:4,z:z*10-6,material}))
const left=(opts={},mass=1,points=[point])=>
  erode(cells,pitch,points,mass,{...defaults,radius:2.2,limit:5,...opts}).map(c=>c.material)

test('断裂保留每个原格，低速保持整体，高速分离',()=>{
  const wall=Array.from({length:12800},(_,i)=>({x:i%80,y:Math.floor(i/160),z:Math.floor(i/80)%2,material:'concrete'}))
  assert.equal(fracture(wall,pitch,[{...point,speed:4}],defaults).length,1)
  const pieces=fracture(wall,pitch,[{...point,speed:40}],defaults)
  assert.ok(pieces.length>1)
  assert.equal(pieces.flat().length,wall.length)
  assert.deepEqual(new Set(pieces.flat()),new Set(wall))
})

test('同速局部撞击保留远端连接，材料越硬断裂范围越小',()=>{
  const sizes=['glass','wood','brick','concrete','metal'].map(material=>{
    const strip=Array.from({length:12800},(_,i)=>({x:i%16,y:Math.floor(i/32),z:Math.floor(i/16)%2,material}))
    const groups=fracture(strip,pitch,[{...point,speed:10}],defaults)
    const far=groups.find(g=>g.includes(strip.at(-1)))
    assert.ok(strip.slice(-3200).every(c=>far.includes(c)))
    return far.length
  })
  assert.ok(sizes.every((n,i)=>!i||n>sizes[i-1]),sizes.join(','))
})

test('材料抗性、阈值、质量及半径上限分别限制删格',()=>{
  assert.deepEqual(left(),['metal'])
  assert.equal(left({threshold:7.14}).length,3)
  assert.equal(left({limit:1}).length,3)
  assert.deepEqual(left({resistance:2}),['concrete','metal'])
  assert.deepEqual(left({},.5),left({resistance:2}))
})

test('分散接触点不重复使用整块质量',()=>{
  const contacts=regions([{...point},{...point,x:10},{...point,x:.6}],point,8)
  assert.equal(contacts.length,2)
  assert.deepEqual(left({},1,contacts),left({},.5))
})
