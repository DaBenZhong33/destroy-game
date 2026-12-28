// 只回放固定步和接触结果，不采帧耗，不代替 load-bench 的九轮验收。
import assert from 'node:assert/strict'
import {launch,streetPage} from './browser.mjs'
import {protocol} from './load-route.mjs'

const shots=protocol.routes.flatMap(({id,shots},i)=>shots.map(({from,aim},k)=>({
  tick:protocol.times[k]+protocol.offset*i,id,from,aim,
}))).sort((a,b)=>a.tick-b.tick)
const browser=await launch()
try {
  const {page,check}=await streetPage(browser,{steps:true,low:true,width:960,height:540})
  await page.keyboard.press('Digit2')
  const hits=[]
  for (const shot of shots) {
    await page.evaluate(({from:[x,y,z],aim:[a,h,c],tick})=>{
      if (tick>preview.tick) preview.advance(tick-preview.tick)
      Object.assign(preview.player,{x,y:y-1.64,z,yaw:Math.atan2(x-a,z-c),
        pitch:Math.atan2(h-y,Math.hypot(x-a,z-c)),vy:0,grounded:true})
    },shot)
    await page.keyboard.down('KeyF')
    const hit=await page.evaluate(()=>{preview.advance(1);return preview.lastStrike})
    await page.keyboard.up('KeyF')
    assert.ok(hit?.allowed && hit.tick===shot.tick && hit.id.startsWith(shot.id+'/'),JSON.stringify({shot,hit}))
    hits.push(hit.id)
  }
  const result=await page.evaluate(({routes,maxSteps})=>{
    const g=preview
    let overlap=false
    while (g.tick<maxSteps && !g.stats().stable) {
      if (!overlap) {
        const owners=new Set()
        for (const d of g.debris) if (!d.body.isFixed() && !d.body.isSleeping()) {
          for (const b of d.boxes) if (b.role==='roof') owners.add(b.id.split('/')[1])
        }
        overlap=routes.every(r=>owners.has(r.id.split('/')[1]))
      }
      g.advance(5)
    }
    const graph=g.grounding()
    const roofs=routes.map(({id})=>{
      let drop=0,volume=0
      for (const d of g.debris) for (const b of d.boxes) if (b.id.startsWith(id+'/') && b.role==='roof') {
        const m=d.matrix.elements,v=b.width*b.height*b.depth
        volume+=v
        drop+=v*(b.y-(m[1]*b.x+m[5]*b.y+m[9]*b.z+m[13]))
      }
      return drop/volume
    })
    return {tick:g.tick,stable:g.stats().stable,overlap,roofs,bodies:g.debris.size,
      boxes:[...g.debris].reduce((n,d)=>n+d.boxes.length,0),
      colliders:[...g.debris].reduce((n,d)=>n+d.body.numColliders(),0),
      unrooted:[...g.debris].filter(d=>graph.get(d.serial)==null).length,
      failed:routes.map(r=>g.buildingLoads.get(r.id).failed.size),impacts:g.impacts.length}
  },protocol)
  check()
  console.log(JSON.stringify({hits,...result}))
  assert.ok(result.stable && result.overlap && result.roofs.every(y=>y>1))
  assert.ok(result.impacts>0 && result.boxes>0)
  assert.equal(result.boxes,result.colliders)
  assert.equal(result.unrooted,0)
  assert.ok(result.failed.every(n=>n===0))
} finally {await browser.close()}
