import assert from 'node:assert/strict'
import test from 'node:test'
import {materialAudit,materialRule,fractureByMaterial} from '../src/game/destruction/materialRules.ts'

const box=(id,material,overrides={})=>({id,kind:'fixture',material,color:0,x:0,y:1,z:0,width:1.6,height:1.2,depth:.1,...overrides})

test('材质规则按部件用途区分玻璃、木材、砖墙与配筋混凝土',()=>{
  assert.equal(materialRule([box('glass','glass')]).response,'glass')
  assert.equal(materialRule([box('wood','wood',{width:1.6,height:.1,depth:.8})]).grain,'x')
  assert.equal(materialRule([box('brick','brick')]).response,'brick')
  assert.equal(materialRule([box('slab','concrete',{role:'slab'})]).response,'rebar')
  assert.equal(materialRule([box('a','glass'),box('b','wood')]).pure,false)
})

test('玻璃有效碰撞和木材劈裂保留全部材料并生成共面碎片',()=>{
  const pane=box('pane','glass')
  const glass=fractureByMaterial([pane],4,0.8)
  assert.equal(glass.length,2)
  assert.equal(glass.flat().reduce((n,p)=>n+p.width*p.height*p.depth,0),pane.width*pane.height*pane.depth)
  const wood=box('wood','wood',{width:1.6,height:.2,depth:.8})
  const pieces=fractureByMaterial([wood],14,0.8)
  assert.equal(pieces.length,2)
  assert.ok(pieces.every(group=>group.every(p=>p.depth<=.8)))
})

test('材质审计保留编号、用途、来源和生效规则',()=>{
  const report=materialAudit([
    {...box('explicit','brick'),materialSource:'explicit'},
    {...box('default','concrete'),materialSource:undefined},
  ])
  assert.deepEqual(report.map(r=>[r.id,r.role,r.material,r.source,r.response]),[
    ['explicit','fixture','brick','explicit','brick'],
    ['default','fixture','concrete','scene-default','concrete'],
  ])
})
