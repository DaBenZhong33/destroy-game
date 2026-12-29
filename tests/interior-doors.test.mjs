import test from 'node:test'
import assert from 'node:assert/strict'
import {partition,placements} from '../src/game/interior/layout.ts'
import {finish,styles} from '../src/game/interior/styles.ts'
import {interiorSupport} from '../src/game/interior/support.ts'
import {template} from '../src/game/interior/identity.ts'
import {intersects} from '../src/game/interior/grid.ts'
import {locomotion} from '../src/game/gameplay/locomotion.ts'
import {spawn} from '../src/game/gameplay/walk.ts'

const id=template+'/btest-v1/1/room/0'
const bounds={x0:0,x1:4,z0:0,z1:4}
const bay={bounds,width:4,depth:4,area:160,local:(a,b,c,d)=>({x0:a,x1:b,z0:c,z1:d})}
const footprint=p=>({x0:p.x-p.width/2,x1:p.x+p.width/2,z0:p.z-p.depth/2,z1:p.z+p.depth/2})
const overlap=(a,b)=>Math.min((a.width+b.width)/2-Math.abs(a.x-b.x),
  (a.height+b.height)/2-Math.abs(a.y-b.y),(a.depth+b.depth)/2-Math.abs(a.z-b.z))>1e-7
const slab={id:'front/btest-v1/ground/0',role:'ground',kind:'floor',material:'concrete',
  x:2,y:.06,z:2,width:4,height:.2,depth:4}
const roof={...slab,id:'front/btest-v1/roof/0',role:'roof',y:3.6}

test('房门：侧开门不占净宽，门框不叠料，家具占地与操作面均避开实体门扇',()=>{
  for(const offset of [.85,2,3.15]) {
    const doorway=partition(bay,id,.16,3.5,offset)
    const parts=finish(styles.loft,doorway.parts,.16,3.5,bounds)
    const door=parts.filter(p=>p.id.includes('/door/'))
    assert.equal(door.length,2)
    assert.equal(parts.filter(p=>p.id.endsWith('/jamb')).length,2)
    assert(Math.abs(doorway.door.x1-doorway.door.x0-1.1)<1e-6)
    for(const p of door) assert(!intersects(footprint(p),doorway.door),p.id)
    for(const [i,p] of parts.entries()) for(const q of parts.slice(i+1)) {
      assert(!overlap(p,q),p.id+' 与 '+q.id+' 重叠')
    }
    const room={id,name:'卧室',bounds,door:doorway.door,obstacles:doorway.obstacles}
    const candidates=[...placements('singleBed',id+'/singleBed/0',.18,room,[])]
    assert(candidates.length)
    for(const {item} of candidates) for(const obstacle of doorway.obstacles) {
      assert(!intersects(item.bounds,obstacle))
      assert(!intersects(item.access,obstacle))
    }
  }
})

test('房门：角色沿门洞真实通过，但门扇本体阻挡横向通行',()=>{
  const doorway=partition(bay,id,.16,3.5,2)
  const parts=finish(styles.nordic,doorway.parts,.16,3.5,bounds)
  const walk=locomotion({buildings:[],sidewalks:[]},[],[slab,roof,...parts])
  const player={...spawn(),x:2,y:.16,z:-.5,yaw:Math.PI,pitch:0}
  for(let i=0;i<45;i++) walk(player,0,1,.04,false,1/60)
  assert(player.z>1.2,'未能从外侧进入房间')
  assert(walk.safe(player))
  const leaf=parts.find(p=>p.id.endsWith('/door/leaf'))
  Object.assign(player,{x:leaf.x-.5,z:.6,y:.18,yaw:-Math.PI/2,vy:0,grounded:true})
  for(let i=0;i<30;i++) walk(player,0,1,.04,false,1/60)
  assert(player.x<leaf.x-.3,'角色穿过了可见门扇')
})

test('房门：铰链侧墙失托时门扇和把手同落，重建重新恢复承托',()=>{
  const doorway=partition(bay,id,.16,3.5,2)
  const parts=finish(styles.deco,doorway.parts,.16,3.5,bounds)
  const support=interiorSupport([slab,roof,...parts])
  assert.deepEqual(support(parts.map(p=>p.id),new Set(),new Map()),[])
  const removed=new Set(parts.filter(p=>p.id.startsWith(id+'/wall/3')).map(p=>p.id))
  const loose=support(removed,removed,new Map()).flat()
  assert.deepEqual(new Set(loose.filter(p=>p.id.includes('/door/')).map(p=>p.id)),
    new Set([id+'/door/leaf',id+'/door/handle']))
  assert.deepEqual(support(parts.map(p=>p.id),new Set(),new Map()),[])
})

test('商铺营业区：开放入口保持宽开口，不生成横挡卖场的房门',()=>{
  const publicRoom=partition(bay,id,.16,3.5,2,true)
  assert(publicRoom.door.x1-publicRoom.door.x0>3.5)
  assert.deepEqual(publicRoom.parts,[])
  assert.deepEqual(publicRoom.walls,[])
  const pieces=finish(styles.loft,publicRoom.parts,.16,3.5,bounds,{id,open:true})
  assert.deepEqual(pieces.map(p=>p.id),['flooring','ceiling','light/0','light/1'].map(s=>id+'/'+s))
  const support=interiorSupport([slab,roof,...pieces])
  assert.deepEqual(support(pieces.map(p=>p.id),new Set(),new Map()),[])
  const fallen=support([roof.id],new Set([roof.id]),new Map()).flat().map(p=>p.id)
  assert.deepEqual(new Set(fallen),new Set(['ceiling','light/0','light/1'].map(s=>id+'/'+s)))
  const narrow={...bay,width:2.6,bounds:{...bounds,x1:2.6}}
  const shop=partition(narrow,id,.16,3.5,1.3,true)
  assert(shop.door.x1-shop.door.x0>2)
})
