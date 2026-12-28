import {readFileSync} from 'node:fs'

// 固定在 V2.12 的前五次共振器瞄点；末次复击不属于负载。
function route(n) {
  const id='front/b'+n+'-v1'
  const {extra}=JSON.parse(readFileSync('docs/nyc/collapse/b'+n+'-v1-full.json','utf8'))
  return {id,shots:extra.hits.slice(0,5).map(({from,aim})=>({from,aim}))}
}
export const protocol={
  version:1, routes:[route(284703),route(464366)], times:[0,126,187,248,309], offset:30,
  loads:['single','serial','overlap'], warmMs:2000, rest:30, maxSteps:3600, afterMs:2000,
  limits:{avgFPS:30,p99ms:66.7,maxMs:500},
}

// 在宿主 rAF 循环旁取样；只由游戏时钟决定每帧物理步数。
export async function sample({protocol:p,load}) {
  const g=window.preview,b=g.bench, generation=g.generation
  if(g.advance||!b||g.missing.size||g.cuts.size||g.debris.size)throw Error('必须从正常时钟的完好街区开始')
  const routes=p.routes.slice(0,load==='single'?1:2)
  const frames=[],steps=[],hits=[],starts=[0,load==='overlap'?p.offset:Infinity]
  const frame=()=>new Promise(requestAnimationFrame)
  const heap=()=>performance.memory.usedJSHeapSize
  function pose({from:[x,y,z],aim:[a,h,c]}) {
    Object.assign(g.player,{x,y:y-1.64,z,yaw:Math.atan2(x-a,z-c),
      pitch:Math.atan2(h-y,Math.hypot(x-a,z-c)),vy:0,grounded:true})
  }
  pose(routes[0].shots[0])
  const warm=await frame()
  while(await frame()-warm<p.warmMs) {}
  const initial={...b.counts(),heap:heap(),tick:g.tick}
  let quiet=0,firstRest,finished=false,shot
  const start=await frame()
  let last=start
  b.fire=()=>{
    shot=undefined
    for(const [i,r] of routes.entries()) {
      const k=p.times.indexOf(steps.length-starts[i])
      if(k===-1)continue
      pose(r.shots[k])
      shot=r.id
      return true
    }
    return false
  }
  b.record=measurement=>{
    if(shot) {
      const hit=g.lastStrike
      hits.push({step:steps.length,shot,id:hit?.id,ok:hit?.tick===g.tick&&hit.allowed&&hit.id.startsWith(shot+'/')})
    }
    let active=0,boxes=0
    const drop=[0,0],volume=[0,0]
    for(const d of g.debris) {
      if(!d.body.isFixed()&&!d.body.isSleeping())active++
      boxes+=d.boxes.length
      const m=d.matrix.elements
      for(const a of d.boxes) {
        if(a.role!=='roof')continue
        const i=a.id.startsWith(routes[0].id+'/')?0:routes[1]&&a.id.startsWith(routes[1].id+'/')?1:-1
        if(i<0)continue
        const v=a.width*a.height*a.depth
        volume[i]+=v
        drop[i]+=v*(a.y-(m[1]*a.x+m[5]*a.y+m[9]*a.z+m[13]))
      }
    }
    const roofs=routes.map((_,i)=>volume[i]?drop[i]/volume[i]:null)
    steps.push({...measurement,active,boxes,roofs})
    const end=starts[load==='serial'&&!firstRest?0:routes.length-1]+p.times.at(-1)
    quiet=!active&&steps.length>end&&g.stats().stable?quiet+1:0
    if(quiet>=p.rest&&load==='serial'&&!firstRest) {
      firstRest={step:steps.length-1,boxes,drop:roofs[0]}
      starts[1]=steps.length
      quiet=0
    }
    finished=quiet>=p.rest
  }
  for(;;) {
    const now=await frame()
    frames.push({ms:now-last,stepCount:steps.length,heap:heap()})
    last=now
    if(finished||steps.length>=p.maxSteps||now-start>240000)break
  }
  b.fire=b.record=undefined
  // 包含最后一次求解和绘制实际占用的间隔。
  frames.push({ms:await frame()-last,stepCount:steps.length,heap:heap()})
  const roots=b.roots()
  const final={stable:finished&&g.stats().stable,unrooted:[...g.debris].filter(d=>roots.get(d.serial)==null).length,
    failed:routes.map(r=>g.buildingLoads.get(r.id).failed.size),
    secondary:g.impacts.length,generations:g.generation-generation}
  await g.rebuild()
  const reset=await frame()
  while(await frame()-reset<p.afterMs) {}
  const rebuilt={...b.counts(),heap:heap(),generations:g.generation-generation,missing:g.missing.size,cuts:g.cuts.size}
  return {frames,steps,hits,starts:starts.slice(0,routes.length),initial,firstRest,final,rebuilt}
}
