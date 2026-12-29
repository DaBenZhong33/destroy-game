import assert from 'node:assert/strict'
import test from 'node:test'
import {defaults,erode,regions} from '../scripts/voxel/energy.mjs'
import {fracture} from '../scripts/voxel/fracture.mjs'

const point={x:.5,y:.5,z:.5,speed:7.14}
const cells=['glass','concrete','metal'].map((material,z)=>({x:2,y:0,z:z-1,material}))
const left=(opts={},mass=1,points=[point])=>
  erode(cells,1,points,mass,{...defaults,radius:2.2,limit:5,...opts}).map(c=>c.material)

test('断裂保留每个原格，低速保持整体，高速分离',()=>{
  const wall=Array.from({length:1600},(_,i)=>({x:i%40,y:Math.floor(i/40),z:0,material:'concrete'}))
  assert.equal(fracture(wall,.2,[{...point,speed:4}],defaults).length,1)
  const pieces=fracture(wall,.2,[{...point,speed:40}],defaults)
  assert.ok(pieces.length>1)
  assert.equal(pieces.flat().length,wall.length)
  assert.deepEqual(new Set(pieces.flat()),new Set(wall))
})

test('同速局部撞击保留远端连接，材料越硬断裂范围越小',()=>{
  const sizes=['glass','wood','brick','concrete','metal'].map(material=>{
    const strip=Array.from({length:1600},(_,i)=>({x:i%8,y:Math.floor(i/8),z:0,material}))
    const groups=fracture(strip,.2,[{...point,speed:10}],defaults)
    const far=groups.find(g=>g.includes(strip.at(-1)))
    assert.ok(strip.slice(-400).every(c=>far.includes(c)))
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
