import test from 'node:test'
import assert from 'node:assert/strict'
import {samples} from '../scripts/interior/samples.mjs'
import {check} from '../scripts/interior/check.mjs'
import {audit,auditEntry,auditLink} from '../scripts/interior/audit.mjs'
import {generateFloor,template} from '../src/game/interior/plan.ts'

const records=samples()
const site=key=>records.find(b=>b.id==='b'+key+'-v1')

test('室内预研：20 栋混合用途逐层可复现、无穿插且门梯和陈设前连通',()=>{
  const {floors,...summary}=check(records)
  assert.deepEqual(summary,{template,buildings:20,levels:120,entries:33,links:100,
    rooms:833,items:2588,parts:58265,routes:3654,skipped:0,minArea:5.32,maxCoverage:.383})
  for(const p of floors) {
    assert.equal(p.use,p.level===1?'shop':'home')
    assert(p.rooms>=2)
    assert.equal(p.skipped,0)
  }
})

test('装修与分段：四种风格不改变空间；相同立面的不同层允许分房和陈设变化',()=>{
  const living=generateFloor(site(719052),2)
  const sofa=living.items.find(i=>i.model==='sofa')
  assert.equal(living.items.find(i=>i.model==='tvStand').turn,(sofa.turn+2)%4)
  const b=site(1158170), initial=generateFloor(b,2)
  const finishes=new Set()
  for(const id of ['nordic','loft','garden','deco']) {
    const p=generateFloor(b,2,'home',id)
    assert.deepEqual(p.rooms,initial.rooms)
    assert.deepEqual(p.items,initial.items)
    assert.deepEqual(audit(b,p),[])
    assert.equal(p.parts.filter(s=>s.id.endsWith('/light/1')).length,p.rooms.length)
    finishes.add(p.parts.find(s=>s.id.endsWith('/wall/2')).color)
  }
  assert.equal(finishes.size,4)
  assert.throws(()=>generateFloor(b,2,'home','invalid'),/未知装修/)
  const variants=[2,3,4].map(n=>generateFloor(b,n))
  assert.equal(new Set(variants.map(p=>JSON.stringify(p.rooms.map(r=>r.door)))).size,3)
  assert.notDeepEqual(variants[0].items.map(i=>i.model),variants[1].items.map(i=>i.model))
})

test('狭颈楼：逐层比对 a1a8fe5 舍弃的 72 个开间原坐标与陈设，缺梯前板必须失败',()=>{
  // 各楼六层的旧版 skipped 边界相同。冻结原值，不能靠减少候选来清零。
  const former={
    15298:[[-29.5155,-25.0155,-48.0815,-45.5815],[-29.6155,-25.4155,-44.1415,-41.5415],
      [-33.9155,-29.5155,-48.0815,-45.5815],[-33.9155,-29.6155,-44.1415,-41.5415]],
    509883:[[-29.4515,-24.9515,-36.513,-33.513],[-29.7515,-25.5515,-40.753,-37.953],
      [-33.8515,-29.4515,-36.513,-33.513],[-33.8515,-29.7515,-40.753,-37.953]],
    510185:[[-29.323,-24.923,-21.1635,-18.3635],[-29.323,-24.923,-25.3035,-22.6035],
      [-33.723,-29.323,-21.1635,-18.2635],[-33.723,-29.323,-25.3035,-22.6035]],
  }
  let count=0
  for(const [key,areas] of Object.entries(former)) {
    const b=site(key)
    for(const {level} of b.stories) {
      const p=generateFloor(b,level)
      for(const area of areas) {
        const room=p.rooms.find(({bounds:r})=>[r.x0,r.x1,r.z0,r.z1].every((v,i)=>Math.abs(v-area[i])<1e-6))
        assert(room && p.items.some(item=>item.id.startsWith(room.id+'/')),p.id+' '+area)
        count++
      }
      assert.equal(p.parts.filter(s=>s.kind==='floor').length,level===1?0:2)
      if(level===2) {
        p.parts=p.parts.filter(s=>s.kind!=='floor')
        assert.match(audit(b,p).join(' '),/未补齐/)
      }
    }
  }
  assert.equal(count,72)
})

test('室内预研：未知商铺数仍为 null，办公室为显式测试，不回写实楼或替换楼板',()=>{
  const b=site(1158170), before=structuredClone(b)
  const ground=generateFloor(b,1)
  assert.equal(ground.inference.shopEvidence[0].value,null)
  assert.match(ground.inference.basis,/缺少/)
  assert.match(generateFloor(site(330336),1).inference.basis,/商铺候选/)
  assert(ground.items.some(i=>i.model==='checkout'))
  for(const level of [1,8,16]) {
    const p=generateFloor(b,level,'office')
    assert.equal(p.use,'office')
    assert.equal(p.inference.confidence,'low')
    assert.match(p.inference.basis,/测试/)
    assert(p.reserved.some(r=>r.type==='lift'))
    assert(p.reserved.some(r=>r.type==='window'))
    assert(p.items.some(i=>i.model==='desk'))
    assert(p.parts.every(x=>!x.role && x.kind!=='floor' && x.id.startsWith(p.id+'/')))
    assert.equal(p.parts.some(x=>x.kind==='step'),level<16)
    assert.deepEqual(audit(b,p),[])
  }
  assert.deepEqual(b,before)
})

test('室内预研：入口、楼板、标高、净高和洞口不满足时给出具体诊断',()=>{
  function reject(level,change,pattern) {
    const b=structuredClone(site(284703))
    change(b)
    const p=generateFloor(b,level)
    assert.match(p.diagnostics.join(' '),pattern)
    assert.equal(p.routes.length,0)
  }
  reject(1,b=>b.stories[0].entrances=[],/首层没有入口/)
  reject(1,b=>b.stories[0].entrances.push('missing'),/缺少门件/)
  reject(2,b=>b.members=b.members.filter(m=>m.role!=='slab'),/没有可用楼板/)
  reject(2,b=>b.stories[2].base+=.1,/标高未对齐/)
  reject(2,b=>b.stories[2].holes=[{...b.stories[2].holes[0],x1:0}],/洞口未对齐/)
  reject(1,b=>b.stories[1].holes=[],/楼梯洞口/)
  reject(1,b=>b.members.push({role:'roof',box:[0,2,0,1,.2,1]}),/净高不足/)
  reject(1,b=>b.members.push({role:'slab',box:[-14,3.69,27,1,.18,1]}),/封堵洞口/)
  reject(1,b=>b.members.push({role:'wall',box:[-16.8,1.5,27,.2,2,12]}),/无可连通/)
  assert.throws(()=>generateFloor(site(284703),30),/无此楼层/)
  assert.throws(()=>generateFloor(site(284703),2,'other'),/未知用途/)
})

test('室内预研：独立复核会拒绝门背障碍和上下层梯前区错位',()=>{
  const b=structuredClone(site(330336))
  const lower=generateFloor(b,1),upper=generateFloor(b,2)
  const door=b.members.find(m=>m.role==='door')
  b.members.push({...door,id:'block',role:'wall',box:door.doorway??door.box})
  assert.match(auditEntry(b,lower).join(' '),/落脚点受阻/)
  for(const r of upper.reserved) if(r.type==='landing') r.bounds.x0+=10
  assert.match(auditLink(lower,upper).join(' '),/梯前区错位/)
})
