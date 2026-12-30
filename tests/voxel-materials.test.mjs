import assert from 'node:assert/strict'
import test from 'node:test'
import {defaults} from '../scripts/voxel/energy.mjs'
import {damageParts,materialRule} from '../scripts/voxel/detached.mjs'
import {sampleMaterial,sampleReinforcedConcrete,thresholds} from '../scripts/voxel/materials.mjs'
import {pitch} from '../scripts/voxel/pitch.mjs'
import {components} from '../scripts/voxel/grid.mjs'
import {drop} from '../scripts/voxel/drop.mjs'

function split(cells,speed,overrides={}){
  const opts={...defaults,...overrides}
  const contact={x:0,y:0,z:0,speed}
  const rule=materialRule(cells,opts)
  const parts=damageParts(cells,pitch,[contact],opts,rule)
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
      assert.equal(new Set(part.map(c=>c[grain])).size,grain==='x'?24:16)
    }
  }
  const parent=materialRule(sampleMaterial('wood'),defaults)
  const strip=sampleMaterial('wood').filter(c=>c.x===0).map(({grain,...cell})=>cell)
  assert.equal(materialRule(strip,defaults,parent).grain,'x')
})

test('中等撞击只断灰缝，强撞击允许脱落的整砖再碎至单格',()=>{
  const cells=sampleMaterial('brick')
  const parts=split(cells,14)
  assert.ok(parts.length>1)
  const ids=new Set(cells.map(c=>c.brickId))
  assert.ok(parts.length<ids.size)
  for(const id of ids)assert.equal(parts.filter(g=>g.some(c=>c.brickId===id)).length,1)
  const unit=parts.find(g=>g.length===128&&g.every(c=>c.brickId===g[0].brickId))
  assert.ok(unit)
  assert.equal(split(unit,14).length,1)
  assert.equal(split(unit,100).length,unit.length)
  assert.equal(split(unit,30,{brickStrength:5}).length,1)
})

test('灰缝局部断开后绕行仍连接，再次撞击不恢复旧连接',()=>{
  const wall=Array.from({length:24},(_,i)=>({x:i%2,y:Math.floor(i/2),z:0,material:'brick',brickId:i%2}))
  const rule=materialRule(wall,defaults)
  const hit=(y,r)=>damageParts(wall,pitch,[{x:pitch,y,z:pitch/2,speed:7}],defaults,r)
  assert.equal(hit(.05,rule).length,1)
  assert.equal(rule.broken.size,6)
  assert.equal(hit(1.15,materialRule(wall,defaults)).length,1)
  assert.equal(hit(1.15,rule).length,2)
  assert.equal(rule.broken.size,12)
})

test('四种试件以 10 厘米格距占用同一 2.4 × 1.6 × 0.4 米区域，砖墙每隔一层错半砖',()=>{
  assert.equal(pitch,.1)
  const wall=sampleMaterial('brick')
  const coordinates=cells=>cells.map(({x,y,z})=>[x,y,z])
  const expected=[]
  for(let x=-12;x<12;x++)for(let y=0;y<16;y++)for(let z=-2;z<2;z++)expected.push([x,y,z])
  for(const cells of [wall,sampleMaterial('wood'),sampleMaterial('concrete'),sampleReinforcedConcrete()]){
    assert.deepEqual(coordinates(cells),expected)
  }
  const bricks=Map.groupBy(wall,c=>c.brickId)
  assert.equal(bricks.size,14)
  for(const cells of bricks.values()){
    const size=['x','y','z'].map(k=>new Set(cells.map(c=>c[k])).size)
    const half=Math.floor(cells[0].y/4)%2===1&&cells.some(c=>c.x===-12||c.x===11)
    assert.deepEqual(size,[half?4:8,4,4])
  }
})

test('混凝土崩落保留远端，结构件和混合件不绕过配筋规则',()=>{
  const cells=sampleMaterial('concrete')
  const parts=split(cells,14)
  assert.ok(parts.length>1)
  const top=cells.filter(c=>c.y>=10)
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
      const r=await drop(cells,pitch,{...defaults,height})
      assert.equal(r.remaining,1536)
      if(kind==='brick'){
        assert.equal(r.bondDamage.length>0,r.impact.speed>thresholds.brick)
        assert.equal(r.bondDamage.some(e=>e.brick>0),height>=20)
        assert.equal(r.count>1,height>=10)
      }else assert.equal(r.count>1,r.impact.speed>thresholds[kind])
      assert.ok(r.breaks.every(b=>b.step>=r.impact.step))
    }
  })
}
