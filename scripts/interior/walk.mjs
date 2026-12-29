import assert from 'node:assert/strict'
import {samples} from './samples.mjs'
import {generateFloor} from '../../src/game/interior/plan.ts'
import {createWalker} from '../../src/game/interior/motion.ts'
import {center} from '../../src/game/interior/grid.ts'

const near=(a,b)=>Math.abs(a-b)<1e-6
function pathTo(plan,point) {
  const route=plan.routes.find(p=>Math.abs(p.at(-1).x-point.x)<=.051 && Math.abs(p.at(-1).z-point.z)<=.051)
  assert(route,plan.id+' 缺少到达路线 '+JSON.stringify(point))
  return route
}

// 每栋只创建一个角色。输入世界坐标位移，不改写位置、标高或当前楼层。
export function walkBuilding(record,plans=record.stories.map(s=>generateFloor(record,s.level))) {
  const {move,position:p}=createWalker(record,plans,1)
  const result={floors:plans.length,routes:0,furniture:0,up:0,down:0}
  function go(target,base,label) {
    move(target.x-p.x,target.z-p.z)
    assert(near(p.x,target.x) && near(p.z,target.z) && near(p.y,base),
      label+' 未到达 '+JSON.stringify({...target,y:base})+' 实际 '+JSON.stringify(p))
  }
  function follow(plan,path) {
    for(const target of path) {
      const board=plan.parts.find(b=>b.flooring && Math.abs(b.x-target.x)<b.width/2+.32-1e-7 &&
        Math.abs(b.z-target.z)<b.depth/2+.32-1e-7)
      go(target,board?board.y+board.height/2:plan.base,plan.id)
    }
  }
  function visit(plan) {
    for(const route of plan.routes) {
      follow(plan,route)
      follow(plan,route.toReversed())
      result.routes++
    }
    for(const item of plan.items) {
      const route=pathTo(plan,center(item.access))
      follow(plan,route)
      const axis=item.turn%2?'x':'z'
      const sign=item.turn<2?1:-1
      const face=item.bounds[axis+(sign===1?'1':'0')]
      move(axis==='x'?-sign:0,axis==='z'?-sign:0)
      const gap=(p[axis]-face)*sign
      assert(gap>=.319999 && gap<.3201,item.id+' 正面碰撞间距异常 '+gap)
      follow(plan,route.toReversed())
      result.furniture++
    }
  }
  function traverse(lower,higher,up) {
    const steps=lower.parts.filter(p=>p.kind==='step').sort((a,b)=>a.y-b.y)
    const platform=steps[steps.length/2-1]
    const axis=platform.depth>platform.width?'x':'z'
    const across=axis==='x'?'z':'x'
    const landing=(plan,i)=>pathTo(plan,center(plan.reserved.filter(r=>r.type==='landing').at(i).bounds))
    const low=landing(lower,0),high=landing(higher,-1)
    const heights=[lower.base,...steps.map(s=>s.y+s.height/2)]
    const turn=step=>({[axis]:platform[axis],[across]:step[across]})
    const path=[low.at(-1),turn(steps[0]),turn(steps.at(-1)),high.at(-1)]
    if(!up) {
      path.reverse()
      heights.reverse()
    }
    follow(up?lower:higher,up?low:high)
    let index=0
    for(const q of path) {
      const dx=q.x-p.x,dz=q.z-p.z
      const n=Math.ceil(Math.hypot(dx,dz)/.04)
      for(let j=0;j<n;j++) {
        move(dx/n,dz/n)
        if(!near(heights[index],p.y)) index++
        assert(near(heights[index],p.y),lower.id+' 跨级或踏空 '+p.y)
      }
      assert(near(q.x,p.x) && near(q.z,p.z),lower.id+' 楼梯受阻 '+JSON.stringify({q,p}))
    }
    assert.equal(index,steps.length,lower.id+' 未走完踏步')
    follow(up?higher:lower,(up?high:low).toReversed())
    result[up?'up':'down']++
  }
  for(let i=0;i<plans.length;i++) {
    if(i) traverse(plans[i-1],plans[i],true)
    visit(plans[i])
  }
  for(let i=plans.length-1;i>0;i--) traverse(plans[i-1],plans[i],false)
  const root=plans[0].routes[0][0]
  assert(near(p.x,root.x) && near(p.z,root.z) && near(p.y,plans[0].base),record.id+' 未回到入口内侧')
  return result
}

if(import.meta.main) {
  const records=samples()
  for(const use of process.argv.includes('--all')?[undefined,'office','home','shop']:[undefined]) {
    const total={}
    for(const record of records) {
      const result=walkBuilding(record,record.stories.map(s=>generateFloor(record,s.level,use)))
      if(!use) console.log(record.id,JSON.stringify(result))
      for(const [k,n] of Object.entries(result)) total[k]=(total[k]??0)+n
    }
    console.log('首层门内往返',use??'混合',JSON.stringify(total))
  }
}
