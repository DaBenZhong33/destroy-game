import test from 'node:test'
import assert from 'node:assert/strict'
import {occupancy} from '../src/game/engine/occupancy.ts'
import {carve,chiselCut} from '../src/game/destruction/fracture.ts'
import {cutGroups} from '../src/game/destruction/connectivity.ts'
import {validOwnership} from '../src/game/persistence/ownership.ts'

const box={id:'test',kind:'step',material:'wood',color:0,x:0,y:0,z:0,width:.32,height:.03,depth:6.07}
const parts=new Map([[box.id,box]])
const count=boxes=>boxes.reduce((n,b)=>n+occupancy(b).count,0)

test('非整格轮廓、超三十层分页面和偏心劈裂保持原格归属',()=>{
  const g=occupancy(box)
  assert.equal(g.count,4*61)
  for(const axis of [g.x,g.y,g.z]) for(let i=0;i<axis.count;i++) {
    assert(Math.abs(axis.face(i+1)-axis.face(i)-.1)<1e-9)
  }
  const cuts=[29,30,60].map(i=>({x:.155,y:0,z:g.z.sample(i),radius:.1,single:true}))
  const left=carve(box,cuts)
  const pieces=cutGroups(left,'z',.437)
  assert.equal(count(left),g.count-3)
  assert.equal(count(pieces.flat()),count(left))
  assert(validOwnership(parts,{retained:[{id:box.id,boxes:[]}],rubble:pieces.map(boxes=>({boxes}))}))
})

test('断面先按真实轮廓判侧，边界及盒外不分裂，邻盒内只切邻盒',()=>{
  const a={...box,x:.06,width:.12}, b={...box,id:'next',x:.22,width:.2}
  for(const x of [-.03,0,.12,.14]) assert.deepEqual(cutGroups([a],'x',x),[[a]])
  const pieces=cutGroups([a,b],'x',.22).flat()
  assert.equal(pieces.filter(p=>p.id===b.id).length,2)
  assert.deepEqual(pieces.filter(p=>p.id===a.id),[a])
})

test('同号残骸不得占用隐式整件或回放余料，允许切断后合法分离',()=>{
  const p={...box,kind:'wall',x:0,width:.5,height:.3,depth:.1}
  const parts=new Map([[p.id,p]])
  const rubble=[{boxes:[p]}]
  assert(!validOwnership(parts,{rubble,cuts:[]}))
  const cuts=[{id:p.id,x:0,y:0,z:0,single:true,radius:.075,depth:.1,axis:'z'}]
  assert(!validOwnership(parts,{rubble,cuts}))
  const [left,right]=cutGroups([p],'x',.05)
  assert(validOwnership(parts,{rubble:[{boxes:left}],retained:[{id:p.id,boxes:right}]}))
  const ring=[[-.1,0],[.1,0],[0,.1],[0,-.1]].map(([x,y])=>({...cuts[0],x,y,released:true}))
  const island={...p,width:.1,height:.1}
  assert(validOwnership(parts,{cuts:ring,rubble:[{boxes:[island]}]}))
  assert(!validOwnership(parts,{cuts:ring,rubble:[{boxes:[{...island,x:.2}]}]}))
})

test('同号搭接轮廓精凿只移除实际命中子盒的一格，存读后保持选择',()=>{
  const a={...box,kind:'fixture',x:0,width:.2,height:.04,depth:.2,color:1}
  const b={...a,y:.01,color:2}
  const p={...a,profile:[a,b]}
  for(const hit of [a,b]) {
    const cut=chiselCut(p,{x:.1,y:0,z:.03},{x:-1,y:0,z:0},true,hit)
    const boxes=carve(p,JSON.parse(JSON.stringify([cut])))
    assert.equal(count(boxes),7)
    assert.equal(count(boxes.filter(q=>q.color===hit.color)),3)
  }
})

test('拒绝错位断面、残骸重复归属与固定动态抢占同一格',()=>{
  const [a,b]=cutGroups([box],'z',.437)
  const save={retained:[{id:box.id,boxes:a}],rubble:[{boxes:b}]}
  assert(validOwnership(parts,save))
  for(const bad of [a[0],b[0],{...b[0],width:.15},{...b[0],z:b[0].z+.01}]) {
    assert(!validOwnership(parts,{...save,rubble:[...save.rubble,{boxes:[bad]}]}))
  }
})
