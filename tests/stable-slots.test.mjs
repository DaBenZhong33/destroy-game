import {test} from 'node:test'
import assert from 'node:assert/strict'
import {stableSlots} from '../src/game/rendering/stableSlots.ts'

test('前墙切掉一盒并新增两块，后方未变的两万件仍在原槽',()=>{
  const slots=stableSlots(),initial=Array.from({length:20000},(_,i)=>({i}))
  for(const p of initial)slots.next.add(p)
  slots.pack()
  const split=[{i:0},{i:0}]
  for(const p of [...split,...initial.slice(1)])slots.next.add(p)
  const next=slots.pack()
  assert.equal(next.length,20001)
  assert.equal(next[0],split[0])
  assert.equal(next.at(-1),split[1])
  assert(initial.slice(1).every((p,i)=>p===next[i+1]))
  for(const p of initial)slots.next.add(p)
  assert.deepEqual(slots.pack(true),initial)
})

test('墙体随机替换、清空、跨页收缩均无残影和重复件',()=>{
  const slots=stableSlots()
  const items=Array.from({length:600},(_,i)=>({i}))
  let seed=1403
  for(let n=0;n<200;n++){
    const next=items.filter(()=>n%17 && ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)%3)>0)
    for(const p of next)slots.next.add(p)
    const actual=slots.pack()
    assert.equal(actual.length,next.length)
    assert.deepEqual(actual.map(p=>p.i).sort((a,b)=>a-b),next.map(p=>p.i))
  }
})
