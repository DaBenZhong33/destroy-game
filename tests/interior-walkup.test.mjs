import test from 'node:test'
import assert from 'node:assert/strict'
import {samples} from '../scripts/interior/samples.mjs'
import {audit,auditEntry,auditLink} from '../scripts/interior/audit.mjs'
import {walkBuilding} from '../scripts/interior/walk.mjs'
import {generateFloor} from '../src/game/interior/plan.ts'
import {interiorSupport} from '../src/game/interior/support.ts'
import {walkupSite} from '../src/game/interior/walkup.ts'
import {walkupScene} from '../src/game/city/types.ts'

test('127667 试装：首层商铺和原洞口不变，四层各前一后两卧，逐层可走且挂点受托',()=>{
  const original=samples().find(r=>r.id===walkupSite)
  const record={...original,layout:walkupScene}
  const plans=record.stories.map(({level})=>generateFloor(record,level))
  assert.deepEqual(plans[0].items,generateFloor(original,1).items)
  for(const [i,p] of plans.entries()) {
    assert.deepEqual([...p.diagnostics,...audit(record,p),...auditEntry(record,p),...(i?auditLink(plans[i-1],p):[])],[])
    assert.deepEqual(p,generateFloor({...record,members:record.members.toReversed()},p.level))
    assert(p.parts.some(b=>b.kind==='rail'))
    if(i) {
      const names=unit=>p.rooms.filter(r=>r.unit===unit).map(r=>r.name).sort()
      assert.deepEqual(names('front'),['卧室','客厅','厨房','卫生间'].sort())
      assert.deepEqual(names('rear'),['主卧','次卧','客厅','厨房','卫生间'].sort())
    }
  }
  const all=plans.flatMap(p=>p.parts)
  const deck=record.members.filter(p=>['slab','roof','ground'].includes(p.role))
    .map(({id,role,box:[x,y,z,width,height,depth]})=>({id,role,x,y,z,width,height,depth}))
  const loose=interiorSupport([...deck,...all])
  assert.deepEqual(loose(all.map(p=>p.id),new Set(),new Map()),[])
  const steps=new Set(plans[1].parts.filter(p=>p.kind==='step').map(p=>p.id))
  assert.deepEqual(new Set(loose(steps,steps,new Map()).flat()),new Set(plans[1].parts.filter(p=>p.kind==='rail')))
  assert.deepEqual(walkBuilding(record,plans),{floors:5,routes:161,furniture:112,up:4,down:4})
})
