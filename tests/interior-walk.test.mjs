import test from 'node:test'
import assert from 'node:assert/strict'
import {samples} from '../scripts/interior/samples.mjs'
import {walkBuilding} from '../scripts/interior/walk.mjs'
import {generateFloor} from '../src/game/interior/plan.ts'
import {stairFlight} from '../src/game/interior/layout.ts'
import {createWalker} from '../src/game/interior/motion.ts'

function scene() {
  const stairs={x0:0,x1:4.1,z0:-1,z1:1}
  const record={id:'probe',stories:[{level:1},{level:2}],members:[
    {role:'ground',box:[0,-.1,0,16,.2,8]},
    {role:'slab',box:[-4,3.1,0,8,.2,8]},
  ]}
  const plans=record.stories.map(({level})=>({
    level,building:record.id,base:level===1?0:3.2,top:level===1?3.2:6.4,
    items:[],diagnostics:[],routes:[[{x:-1,z:-.5}]],
    parts:level===1?stairFlight(stairs,'probe',0,3.2,false):[],
    reserved:[{type:'stairs',bounds:stairs}],
  }))
  return {floor:plans[0],start:()=>createWalker(record,plans,1)}
}

const near=(a,b)=>assert(Math.abs(a-b)<.0001,a+' 应接近 '+b)

test('室内漫游：大步遇薄墙停下并沿墙滑动，空井和楼板外不可进入',()=>{
  const {floor,start}=scene()
  floor.parts.push({kind:'wall',x:-2,y:1,z:0,width:.002,height:2,depth:8})
  floor.reserved.push({type:'lift',bounds:{x0:-2,x1:0,z0:1,z1:2}})
  const {position:p,move}=start()
  move(-8,1)
  near(p.x,-1.679)
  near(p.z,.5)
  move(0,3)
  near(p.z,.68)
  move(0,-8)
  near(p.z,-3.68)
  assert.throws(()=>move(NaN,0),/无效/)
})

test('室内漫游：吊灯净高恰好 1.8 米可通过，低 1 毫米或踏上一级则受阻',()=>{
  const {floor,start}=scene()
  const lamp={kind:'fixture',x:-2,y:1.9,z:-.5,width:.2,height:.2,depth:.2}
  floor.parts.push(lamp)
  const clear=start()
  clear.move(-2,0)
  near(clear.position.x,-3)
  lamp.y-=.001
  const low=start()
  low.move(-2,0)
  near(low.position.x,-1.58)
  Object.assign(lamp,{x:-.3,y:2})
  const climb=start()
  climb.move(1,0)
  near(climb.position.x,-.32)
  near(climb.position.y,0)
})

test('室内漫游：缺踏步停下，完好双跑不能半途横穿，须在通宽平台折返',()=>{
  const {floor,start}=scene()
  const {move,position:p}=start()
  move(1.5,0)
  move(0,1)
  near(p.z,-.32)
  move(5,0)
  near(p.x,3.78)
  near(p.y,1.6)
  move(0,.5-p.z)
  move(-1-p.x,0)
  near(p.y,3.2)
  near(p.x,-1)
  floor.parts.splice(1,1)
  const broken=start()
  broken.move(6,0)
  assert(broken.position.x<.1)
  near(broken.position.y,floor.parts[0].height)
})

test('室内漫游：转角楼与狭颈楼逐层访房、碰触每件家具并连续上下楼',()=>{
  const records=samples()
  for(const [id,use] of [['b719052-v1',undefined],['b15298-v1','office']]) {
    const record=records.find(r=>r.id===id)
    const plans=record.stories.map(s=>generateFloor(record,s.level,use))
    const report=walkBuilding(record,plans)
    assert.equal(report.furniture,plans.flatMap(p=>p.items).length)
    assert.equal(report.routes,plans.flatMap(p=>p.routes).length)
    assert.equal(report.up,plans.length-1)
    assert.equal(report.down,plans.length-1)
  }
})
