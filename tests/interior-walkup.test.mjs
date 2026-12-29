import test from 'node:test'
import assert from 'node:assert/strict'
import {samples} from '../scripts/interior/samples.mjs'
import {audit,auditEntry,auditLink} from '../scripts/interior/audit.mjs'
import {walkBuilding} from '../scripts/interior/walk.mjs'
import {generateFloor} from '../src/game/interior/plan.ts'
import {center,floorGrid} from '../src/game/interior/grid.ts'
import {interiorSupport} from '../src/game/interior/support.ts'
import {walkupSite} from '../src/game/interior/walkup.ts'
import {walkupScene} from '../src/game/city/types.ts'

test('127667 试装：首层商铺和原洞口不变，四层各前一后两卧',()=>{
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
  assert.deepEqual(walkBuilding(record,plans),{floors:5,routes:161,furniture:112,up:4,down:4})
})

function checkSupport(record,plans) {
  const all=plans.flatMap(p=>p.parts)
  const deck=record.members.filter(p=>['slab','roof','ground'].includes(p.role))
    .map(({id,role,box:[x,y,z,width,height,depth]})=>({id,role,x,y,z,width,height,depth}))
  const loose=interiorSupport([...deck,...all])
  assert.deepEqual(loose(all.map(p=>p.id),new Set(),new Map()),[])
  const steps=new Set(plans[1].parts.filter(p=>p.kind==='step').map(p=>p.id))
  assert.deepEqual(new Set(loose(steps,steps,new Map()).flat()),new Set(plans[1].parts.filter(p=>p.kind==='rail')))
}

// 只保留结构和隔墙，逐个封门。家具不能代替墙封住绕行的缺口。
function checkDoors(record,floor) {
  const deck=[],fixed=floor.reserved.filter(r=>['stairs','lift'].includes(r.type)).map(r=>r.bounds)
  function add(x,y,z,w,h,d) {
    const rect={x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2}
    if(Math.abs(y+h/2-floor.base)<1e-6)deck.push(rect)
    else if(y+h/2>floor.base && y-h/2<floor.base+1.8)fixed.push(rect)
  }
  for(const m of record.members)add(...m.box)
  for(const p of floor.parts)if(['wall','floor'].includes(p.kind))add(p.x,p.y,p.z,p.width,p.height,p.depth)
  const grid=floorGrid(deck,fixed)
  const start=floor.routeTargets.find(t=>t.kind==='landing').point
  for(const room of floor.rooms) {
    if(room.name==='厨房')continue
    const item=floor.items.find(i=>i.id.startsWith(room.id+'/'))
    const points=[start,center(item.access)]
    assert(grid.routes([],points),room.id+' 门洞不通')
    assert.equal(grid.routes([room.door],points),null,room.id+' 可绕过隔墙')
  }
}

test('20 栋试装：逐层核对分户、陈设、支撑和折返楼梯往返',()=>{
  const records=samples()
  assert.equal(records.length,20)
  let levels=0
  for(const original of records) {
    const record={...original,layout:walkupScene}
    const plans=record.stories.map(({level})=>generateFloor(record,level))
    levels+=plans.length
    checkSupport(record,plans)
    if(record.id===walkupSite)continue
    for(const [i,p] of plans.entries()) {
      assert.deepEqual([...p.diagnostics,...audit(record,p),...auditEntry(record,p),...(i?auditLink(plans[i-1],p):[])],[],p.id)
      assert.deepEqual(p,generateFloor({...record,members:record.members.toReversed()},p.level))
      assert(p.parts.some(b=>b.kind==='rail'))
      if(!i) {
        assert.equal(p.shopAccess.length,record.stories[0].entrances.length)
        continue
      }
      for(const unit of ['front','rear']) {
        const rooms=p.rooms.filter(r=>r.unit===unit)
        assert(rooms.some(r=>r.name==='卫生间')&&rooms.some(r=>r.name.includes('卧')))
        assert(rooms.some(r=>r.name.includes('客厅'))&&rooms.some(r=>r.name.includes('厨房')))
        for(const room of rooms) {
          const models=p.items.filter(t=>t.id.startsWith(room.id+'/')).map(t=>t.model)
          if(room.name.includes('卧'))assert(models.includes('bed')||models.includes('singleBed'),room.id)
          if(room.name.includes('客厅'))assert(models.some(m=>['chair','armchair','sofa'].includes(m)),room.id)
          if(room.name.includes('厨房'))assert(models.includes('kitchen'),room.id)
          if(room.name==='卫生间')assert(models.includes('toilet'),room.id)
        }
      }
      checkDoors(record,p)
    }
    const walked=walkBuilding(record,plans)
    assert.equal(walked.up,plans.length-1)
    assert.equal(walked.down,walked.up)
    assert.equal(walked.furniture,plans.flatMap(p=>p.items).length)
  }
  assert.equal(levels,120)
})
