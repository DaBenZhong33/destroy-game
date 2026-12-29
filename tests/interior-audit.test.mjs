import test from 'node:test'
import assert from 'node:assert/strict'
import {audit} from '../scripts/interior/audit.mjs'

function fixture() {
  const level={level:1,base:0,top:3}
  const record={
    stories:[{...level,holes:[],entrances:['entry']}],
    members:[
      {id:'left',role:'ground',box:[1.5,-.1,2,3,.2,4]},
      {id:'right',role:'ground',box:[4.5,-.1,2,3,.2,4]},
    ],
  }
  const door={x0:2,x1:3,z0:1.5,z1:2.5}
  const plan={...level,
    routes:[[{x:1,z:2},{x:2.5,z:2}],[{x:1,z:2},{x:5,z:2}]],
    rooms:[{name:'卧室',door}],
    reserved:[{type:'entry',bounds:{x0:.5,x1:1.5,z0:1.5,z1:2.5}},{type:'door',bounds:door}],
    items:[{id:'cabinet',bounds:{x0:4.6,x1:5.4,z0:2.6,z1:3.4},access:{x0:4.6,x1:5.4,z0:1.8,z1:2.6}}],
    parts:[{id:'cabinet/body',kind:'furniture',x:5,y:.52,z:3,width:.8,height:1,depth:.8},
      {id:'flooring',kind:'fixture',flooring:'tile',x:5,y:.01,z:3,width:2,height:.02,depth:2}],
  }
  assert.deepEqual(audit(record,plan),[])
  return {record,plan,check:pattern=>assert.match(audit(record,plan).join('\n'),pattern)}
}

test('室内独立验算：家具必须贴合地板饰面',()=>{
  const {plan,check}=fixture()
  plan.parts[0].y+=.001
  check(/离地/)
  plan.parts[0].y-=.001
  plan.parts.pop()
  check(/离地/)
})

test('室内独立验算：通路中段不能越过毫米级断板或擦入净高内的横梁',()=>{
  const {record,check}=fixture()
  const right=record.members[1].box
  right[0]+=.001
  check(/通路越界/)
  right[0]-=.001
  record.members.push({id:'beam',role:'beam',box:[3.8,1.899,2.419,1,.2,.2]})
  check(/通路受阻.*beam/)
})

test('室内独立验算：拒绝穿插、重复编号、侵占房门或家具正面净空',()=>{
  const {plan,check}=fixture()
  const part={...plan.parts[0]}
  plan.parts.push(part)
  check(/重复部件编号/)
  check(/实体重叠/)
  Object.assign(part,{id:'wall',x:2.5,z:2.8})
  check(/侵入预留区 door/)
  Object.assign(part,{x:5,z:2.5})
  check(/家具正面净空不足/)
})

test('室内独立验算：到达目标的孤立路线不算连通，缺失目标也不算通过',()=>{
  const {plan,check}=fixture()
  plan.routes[1][0]={x:4,z:2}
  check(/通路起点不连通/)
  plan.routes.pop()
  check(/通路未到达 cabinet/)
})

test('室内独立验算：踏步不得错位、超高、穿出洞口或提前终止',()=>{
  const {record,plan,check}=fixture()
  const hole={type:'stairs',x0:1,x1:5.8,z0:.1,z1:1.1}
  record.stories.push({level:2,base:3,top:6,holes:[hole],entrances:[]})
  plan.reserved.push({type:'stairs',bounds:hole},{type:'landing',bounds:plan.reserved[0].bounds})
  for(let i=0;i<16;i++) plan.parts.push({
    id:'steps/'+i,kind:'step',x:1.15+i*.3,y:(i+1)*3/16-.025,z:.6,width:.3,height:.05,depth:1,
  })
  assert.deepEqual(audit(record,plan),[])
  const first=plan.parts.find(p=>p.kind==='step')
  first.x-=.001
  check(/踏步断开/)
  check(/楼梯越出洞口/)
  first.y+=.01
  check(/踏步高差异常/)
  plan.parts.pop()
  check(/楼梯未到达上层板顶/)
})
