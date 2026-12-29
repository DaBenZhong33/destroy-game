import assert from 'node:assert/strict'
import test from 'node:test'
import {defaults} from '../scripts/voxel/energy.mjs'
import {damageParts,materialRule} from '../scripts/voxel/detached.mjs'
import {sampleMaterial,thresholds} from '../scripts/voxel/materials.mjs'
import {components} from '../scripts/voxel/grid.mjs'
import {drop} from '../scripts/voxel/drop.mjs'

function split(cells,speed,overrides={}){
  const opts={...defaults,...overrides}
  const contact={x:0,y:0,z:0,speed}
  const rule=materialRule(cells,opts)
  const parts=damageParts(cells,.2,[contact],opts,rule)
  assert.equal(parts.flat().length,cells.length)
  assert.deepEqual(new Set(parts.flat()),new Set(cells))
  assert.ok(parts.every(part=>components(part).length===1))
  return parts
}

test('木板沿声明的木纹劈开，碎片继承原纹理方向',()=>{
  for(const grain of ['x','y']){
    const cells=sampleMaterial('wood').map(c=>({...c,grain}))
    const parts=split(cells,14)
    assert.ok(parts.length>1)
    for(const part of parts){
      assert.equal(new Set(part.map(c=>c[grain])).size,grain==='x'?12:8)
    }
  }
  const parent=materialRule(sampleMaterial('wood'),defaults)
  const strip=sampleMaterial('wood').filter(c=>c.x===0).map(({grain,...cell})=>cell)
  assert.equal(materialRule(strip,defaults,parent).grain,'x')
})

test('错缝砖墙脱落时不切穿单砖，远端灰缝仍粘连',()=>{
  const cells=sampleMaterial('brick')
  const parts=split(cells,14)
  assert.ok(parts.length>1)
  const ids=new Set(cells.map(c=>c.brickId))
  assert.ok(parts.length<ids.size)
  for(const id of ids)assert.equal(parts.filter(g=>g.some(c=>c.brickId===id)).length,1)
})

test('混凝土崩落保留远端，结构件和混合件不绕过配筋规则',()=>{
  const cells=sampleMaterial('concrete')
  const parts=split(cells,14)
  assert.ok(parts.length>1)
  const top=cells.filter(c=>c.y>=5)
  assert.ok(parts.some(group=>top.every(c=>group.includes(c))))
  assert.equal(materialRule(cells.map(c=>({...c,role:'slab'})),defaults).kind,undefined)
  assert.equal(materialRule([...cells,{material:'wood'}],defaults).kind,undefined)
})

for(const kind of Object.keys(thresholds)){
  test(kind+' 落地受独立阈值控制，低速与关闭损伤时不分裂',async()=>{
    const cells=sampleMaterial(kind)
    assert.equal(split(cells,thresholds[kind]).length,1)
    assert.equal(split(cells,18,{materialThreshold:20}).length,1)
    assert.equal(split(cells,18,{damage:false}).length,1)
    for(const height of [1,2.6,5,10,20,50,100]){
      const r=await drop(cells,.2,{...defaults,height})
      assert.equal(r.remaining,192)
      assert.equal(r.count>1,r.impact.speed>thresholds[kind])
      assert.ok(r.breaks.every(b=>b.step>=r.impact.step))
    }
  })
}
