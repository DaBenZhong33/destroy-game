import assert from 'node:assert/strict'
import test from 'node:test'
import {childMaterialState,exposedBars,createMaterialState,materialAudit,materialImpact,materialRule,fractureByMaterial} from '../src/game/destruction/materialRules.ts'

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
  const glass=fractureByMaterial([pane],4,{x:.8,y:1,z:0})
  assert.ok(glass.length>1)
  assert.ok(Math.abs(glass.flat().reduce((n,p)=>n+p.width*p.height*p.depth,0)-pane.width*pane.height*pane.depth)<1e-9)
  const wood=box('wood','wood',{width:1.6,height:.2,depth:.8})
  const pieces=fractureByMaterial([wood],14,{x:0,y:1,z:.4})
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

test('配筋和金属梁状态在有效撞击后记录露筋、断筋、屈服和断裂',()=>{
  const slab=box('slab','concrete',{role:'slab',width:4,height:.2,depth:2})
  const rebar=createMaterialState([slab])
  materialImpact(rebar,10,{x:0,y:1,z:0},[slab])
  assert.ok(rebar.rebar.length>0 && rebar.rebar.every(bar=>bar.exposed))
  materialImpact(rebar,25,{x:0,y:1,z:0},[slab])
  assert.ok(rebar.rebar.some(bar=>bar.broken))
  const beam=box('beam','metal',{role:'beam',width:4,height:.4,depth:.4})
  const metal=createMaterialState([beam])
  materialImpact(metal,15,{x:0,y:1,z:0},[beam])
  assert.equal(metal.bend?.yielded,true)
  assert.equal(metal.bend?.broken,false)
  materialImpact(metal,25,{x:0,y:1,z:0},[beam])
  assert.equal(metal.bend?.broken,true)
  assert.equal(metal.bend?.segments,2)
})

test('混合材质不共享单一规则，子块可重新选择各自材质状态',()=>{
  const mixed=[box('glass','glass'),box('wood','wood',{x:2})]
  assert.equal(materialRule(mixed).pure,false)
  assert.equal(createMaterialState([mixed[0]]).response,'glass')
  assert.equal(createMaterialState([mixed[1]]).response,'wood')
  assert.equal(fractureByMaterial(mixed,20,{x:0,y:0,z:0}).length,1)
})

test('错缝砖墙弱撞绕行留缝，强撞破砖，材料守恒',()=>{
  const wall=box('wall','brick')
  const point={x:.15,y:1.05,z:0}
  const state=createMaterialState([wall])
  materialImpact(state,7,point,[wall])
  const weak=fractureByMaterial([wall],7,point,state)
  assert.equal(weak.length,1)
  assert(state.brokenBonds.length>0)
  assert(weak[0].some(b=>Math.abs(b.width-.4)<1e-6))
  const next=childMaterialState(state,weak[0])
  assert.deepEqual(next.brokenBonds,state.brokenBonds)
  materialImpact(next,25,point,weak[0])
  const strong=fractureByMaterial(weak[0],25,point,next)
  assert(strong.length>1)
  assert(Math.abs(strong.flat().reduce((s,b)=>s+b.width*b.height,0)-1.92)<1e-6)
})

test('素混凝土局部剥落，柱纵筋和梁筋随强撞露出断口',()=>{
  const point={x:0,y:1,z:0}
  const block=box('block','concrete',{depth:.4})
  const [chip,rest]=fractureByMaterial([block],12,point)
  assert(chip[0].width<.21 && rest.some(b=>b.width>.5))
  for(const role of ['column','wall','beam','slab','roof']){
    const part={...block,role}
    const state=createMaterialState([part])
    assert.equal(state.rebar[0].axis,['column','wall'].includes(role)?'y':'x')
    materialImpact(state,12,point,[part])
    assert.equal(exposedBars(state,[part]).length,1)
    materialImpact(state,26,point,[part])
    assert.equal(exposedBars(state,[part]).length,2)
  }
})

test('混合母件拆开后两个钢梁子件独立屈服',()=>{
  const beam=box('beam','metal',{role:'beam'})
  const parent=createMaterialState([beam,box('wood','wood')])
  const left=childMaterialState(parent,[beam]),right=childMaterialState(parent,[beam])
  materialImpact(left,14,beam,[beam])
  assert(left.bend.yielded && !right.bend && !parent.bend)
})
