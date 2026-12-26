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
    rooms:748,items:1933,parts:25838,routes:2914,skipped:72})
  for(const p of floors) {
    assert.equal(p.use,p.level===1?'shop':'home')
    assert(p.rooms>=2)
    if(p.skipped) {
      assert.match(p.building,/^b(15298|509883|510185)-v1$/)
      assert.equal(p.skipped,4)
    }
  }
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
  b.members.push({...door,id:'block',role:'wall'})
  assert.match(auditEntry(b,lower).join(' '),/落脚点受阻/)
  for(const r of upper.reserved) if(r.type==='landing') r.bounds.x0+=10
  assert.match(auditLink(lower,upper).join(' '),/梯前区错位/)
})
