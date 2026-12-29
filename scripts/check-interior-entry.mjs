import assert from 'node:assert/strict'
import {samples} from './interior/samples.mjs'
import {buildInteriorPlans} from '../src/game/interior/assembly.ts'
import {template} from '../src/game/interior/identity.ts'
import {landingView} from '../src/game/interior/walkup.ts'
import {walkupScene} from '../src/game/city/types.ts'
import {launch,streetPage} from './nyc/browser.mjs'

function slim(floor) {
  return {
    id:floor.id,
    level:floor.level,
    base:floor.base,
    entries:floor.entryRoutes,
    shops:floor.shopAccess,
    steps:floor.parts.filter(part=>part.kind==='step').map(({x,y,z,width,height,depth})=>({x,y,z,width,height,depth})),
    targets:floor.routeTargets.map((target,index)=>({target,path:floor.routes[index]})),
  }
}

const walkup=process.argv.includes('--walkup')
const bundle=buildInteriorPlans(samples().map(record=>walkup?{...record,layout:walkupScene}:record))
const buildings=new Map()
for(const floor of bundle.floors) {
  if(!buildings.has(floor.building))buildings.set(floor.building,[])
  buildings.get(floor.building).push(slim(floor))
}

const browser=await launch()
try {
  const {page,check}=await streetPage(browser,{sample:true,width:1280,height:720,steps:true,walkup,
    webgl:process.argv.includes('--webgl')})
  try {
    const ids=await page.evaluate(prefix=>preview.blueprint.parts.filter(p=>p.id.startsWith(prefix)).map(p=>p.id),template+'/')
    assert.deepEqual(ids,bundle.parts.map(p=>p.id),'正式样本室内部件与计划不一致')
    if(walkup) {
      assert(await page.evaluate(()=>{
        preview.advance(6)
        return preview.walk.safe(preview.player) && Math.abs(preview.player.y-3.78)<.01 &&
          preview.target(0)?.id.includes('/step/')
      }),'试装初始机位未对准楼梯')
      const views=bundle.floors.map(f=>({id:f.id,pose:landingView(f)}))
      const invalid=await page.evaluate(views=>views.filter(v=>!preview.walk.safe(v.pose)),views)
      assert.deepEqual(invalid,[],'楼层起点不可站立')
    }
    for(const [building,floors] of buildings) {
      const first=floors[0]
      assert(first.entries.length,building+' 缺少首层入口')
      // 每扇门均核对真实门洞、门内至公共路线的连接以及返回街面；不能只走首门。
      for(const entry of first.entries) {
        const target=first.targets.find(({target})=>target.kind==='entry'&&target.id===entry.source)
        assert(target,entry.source+' 缺少室内连接路线')
        const shop=first.shops.find(shop=>shop.entrance===entry.source)
        assert(shop?.path.length,entry.source+' 缺少通往营业区的路线')
        await page.evaluate(({entry,path,shop,id})=>{
          const p=preview.player
          Object.assign(p,{x:entry.outside.x,y:preview.ground(entry.outside.x,entry.outside.z),z:entry.outside.z,
            yaw:Math.atan2(-(entry.inside.x-entry.outside.x),-(entry.inside.z-entry.outside.z)),pitch:0,vy:0,grounded:true})
          // 路面查询是点高度；脚印跨路缘时先由正常移动更新落脚高度。
          preview.walk(p,0,0,0,false,1/60)
          if(!preview.walk.safe(p)) throw new Error('入口街外起点不可站立 '+id)
          const eye=p.y+1.64
          const hit=preview.aim([p.x,eye,p.z],[entry.inside.x,eye,entry.inside.z],0)
          const distance=Math.hypot(entry.inside.x-p.x,entry.inside.z-p.z)
          if(hit && hit.distance<distance-.05) throw new Error('可见门洞仍被实体遮挡 '+id+' '+JSON.stringify(hit))
          function moveTo(target) {
            for(let i=0;i<1200;i++) {
              const dx=target.x-p.x,dz=target.z-p.z,d=Math.hypot(dx,dz)
              if(d<.04)return
              p.yaw=Math.atan2(-dx,-dz)
              preview.walk(p,0,1,Math.min(.04,d),false,1/60)
            }
            throw new Error('入口往返受阻 '+id+' '+JSON.stringify({target,player:{x:p.x,y:p.y,z:p.z}}))
          }
          moveTo(entry.inside)
          for(const point of shop.path)moveTo(point)
          for(const point of shop.path.toReversed())moveTo(point)
          moveTo(entry.inside)
          for(const point of path.toReversed())moveTo(point)
          for(const point of path)moveTo(point)
          moveTo(entry.inside)
          moveTo(entry.outside)
        },{entry,path:target.path,shop,id:entry.source})
      }
      const move=await page.evaluate(({entry,id})=>{
        const p=preview.player
        Object.assign(p,{x:entry.outside.x,y:preview.ground(entry.outside.x,entry.outside.z),z:entry.outside.z,
          yaw:Math.atan2(-(entry.inside.x-entry.outside.x),-(entry.inside.z-entry.outside.z)),pitch:0,vy:0,grounded:true})
        preview.walk(p,0,0,0,false,1/60)
        function moveTo(target) {
          for(let i=0;i<1200;i++) {
            const dx=target.x-p.x,dz=target.z-p.z,d=Math.hypot(dx,dz)
            if(d<.04)return
            p.yaw=Math.atan2(-dx,-dz)
            preview.walk(p,0,1,Math.min(.04,d),false,1/60)
          }
          throw new Error('路径未到达 '+id+' '+JSON.stringify({target,player:{x:p.x,y:p.y,z:p.z}}))
        }
        moveTo(entry.inside)
        return {x:p.x,y:p.y,z:p.z}
      },{entry:first.entries[0],id:first.id})
      assert(Math.hypot(move.x-first.entries[0].inside.x,move.z-first.entries[0].inside.z)<.08,building+' 未从街面进入')
      const walk=async (floor,mode='root')=>page.evaluate(({floor,mode})=>{
        const p=preview.player
        const roots=floor.targets.filter(({target})=>target.kind==='entry'||target.kind==='landing')
        const root=roots[0]
        function moveTo(target) {
          for(let i=0;i<1200;i++) {
            const dx=target.x-p.x,dz=target.z-p.z,d=Math.hypot(dx,dz)
            if(d<.04)return
            p.yaw=Math.atan2(-dx,-dz)
            preview.walk(p,0,1,Math.min(.04,d),false,1/60)
          }
          throw new Error('路径未到达 '+JSON.stringify(target))
        }
        const up=floor.targets.find(({target})=>target.kind==='landing'&&target.id.endsWith('/up'))
        const down=floor.targets.find(({target})=>target.kind==='landing'&&target.id.endsWith('/down'))
        const follow=(path,reverse=false)=>{
          for(const point of (reverse?path.toReversed():path))moveTo(point)
        }
        if(mode==='fromDown' && up)follow(up.path,true)
        if(mode==='fromUp' && root.target.kind==='entry' && up)follow(up.path,true)
        const visit=mode==='toUp'||mode==='fromDown'
        if(visit) for(const item of floor.targets.filter(({target})=>target.kind==='room'||target.kind==='item')) {
          follow(item.path)
          follow(item.path,true)
        }
        if(mode==='toUp' && up)follow(up.path)
        if(mode==='toDown' && down)follow(down.path)
        return {x:p.x,y:p.y,z:p.z}
      },{floor,mode})
      for(let i=0;i<floors.length-1;i++) {
        const lower=floors[i],higher=floors[i+1]
        await walk(lower,i===0?'toUp':'fromDown')
        const steps=lower.steps.toSorted((a,b)=>a.y-b.y)
        assert(steps.length,'缺少楼梯踏步 '+building+' '+lower.level)
        const platform=steps[steps.length/2-1]
        const axis=platform.depth>platform.width?'x':'z', across=axis==='x'?'z':'x'
        const turn=step=>({[axis]:platform[axis],[across]:step[across]})
        const low=lower.targets.find(({target})=>target.kind==='landing'&&target.id.endsWith('/up')).path
        const high=higher.targets.find(({target})=>target.kind==='landing'&&target.id.endsWith('/down')).path
        const stair=[low.at(-1),turn(steps[0]),turn(steps.at(-1)),high.at(-1)]
        await page.evaluate(stair=>{
          const p=preview.player
          for(const target of stair) {
            for(let i=0;i<1200;i++) {
              const dx=target.x-p.x,dz=target.z-p.z,d=Math.hypot(dx,dz)
              if(d<.04)break
              p.yaw=Math.atan2(-dx,-dz)
              preview.walk(p,0,1,Math.min(.04,d),false,1/60)
              if(i===1199)throw new Error('楼梯路径未到达 '+JSON.stringify(target))
            }
          }
        },stair)
        const pose=await page.evaluate(()=>({...preview.player}))
        assert(Math.abs(pose.y-higher.base)<.08,building+' 未到达 '+higher.level+' 层')
      }
      await walk(floors.at(-1),'fromDown')
      for(let i=floors.length-1;i>0;i--) {
        const lower=floors[i-1],higher=floors[i]
        await walk(higher,'toDown')
        const steps=lower.steps.toSorted((a,b)=>a.y-b.y),platform=steps[steps.length/2-1]
        const axis=platform.depth>platform.width?'x':'z', across=axis==='x'?'z':'x'
        const turn=step=>({[axis]:platform[axis],[across]:step[across]})
        const low=lower.targets.find(({target})=>target.kind==='landing'&&target.id.endsWith('/up')).path
        const high=higher.targets.find(({target})=>target.kind==='landing'&&target.id.endsWith('/down')).path
        const stair=[high.at(-1),turn(steps.at(-1)),turn(steps[0]),low.at(-1)]
        await page.evaluate(stair=>{
          const p=preview.player
          for(const target of stair) {
            for(let i=0;i<1200;i++) {
              const dx=target.x-p.x,dz=target.z-p.z,d=Math.hypot(dx,dz)
              if(d<.04)break
              p.yaw=Math.atan2(-dx,-dz)
              preview.walk(p,0,1,Math.min(.04,d),false,1/60)
              if(i===1199)throw new Error('下楼路径未到达 '+JSON.stringify(target))
            }
          }
        },stair)
        await walk(lower,'fromUp')
      }
      await page.evaluate(entry=>{
        const p=preview.player
        p.yaw=Math.atan2(-(entry.outside.x-entry.inside.x),-(entry.outside.z-entry.inside.z))
        for(let i=0;i<1200;i++) {
          const dx=entry.outside.x-p.x,dz=entry.outside.z-p.z,d=Math.hypot(dx,dz)
          if(d<.04)return
          p.yaw=Math.atan2(-dx,-dz)
          preview.walk(p,0,1,Math.min(.04,d),false,1/60)
        }
        throw new Error('未返回街面')
      },first.entries[0])
      check()
      console.log(building,first.entries.length+' 个可见入口及营业区、家具正面、逐层通行和返回通过')
    }
  } finally {await page.close()}
} finally {await browser.close()}
