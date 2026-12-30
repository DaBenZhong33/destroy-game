import test from 'node:test'
import assert from 'node:assert/strict'
import {occupancy} from '../src/game/engine/occupancy.ts'
import {carve} from '../src/game/destruction/fracture.ts'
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
  assert(validOwnership(parts,{rubble:pieces.map(boxes=>({boxes}))}))
})

test('拒绝错位断面、残骸重复归属与固定动态抢占同一格',()=>{
  const [a,b]=cutGroups([box],'z',.437)
  const save={retained:[{id:box.id,boxes:a}],rubble:[{boxes:b}]}
  assert(validOwnership(parts,save))
  for(const bad of [a[0],b[0],{...b[0],width:.15},{...b[0],z:b[0].z+.01}]) {
    assert(!validOwnership(parts,{...save,rubble:[...save.rubble,{boxes:[bad]}]}))
  }
})
