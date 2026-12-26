import assert from 'node:assert/strict'
import {launch,streetPage} from './browser.mjs'
import {routes,verifyApproach} from './collapse-routes.mjs'
import {probe} from './collapse-probe.mjs'
import {evidence} from './collapse-evidence.mjs'

const browser=await launch()
const dir=process.argv.includes('--record')?'docs/nyc/collapse':'checks/collapse'
const filter=process.argv.slice(2).filter(a=>/^\d+$/.test(a))
const handling=process.argv.includes('--handling')
assert(!handling||!process.argv.includes('--record'))

// 完好和停稳截图使用同一观察位。每次挥击另查可步行路线和遮挡，使用真实键盘输入。
async function run({page,check},id,name,shots) {
  const full=name==='full',prefix=id+'/'
  const {frame,finish}=await evidence(page,id,name,dir)
  const advance=n=>page.evaluate(n=>preview.advance(n),n)
  const pose=({from,aim})=>page.evaluate(({from:[x,h,z],aim:[a,b,c]})=>{
    Object.assign(preview.player,{x,y:h-1.64,z,grounded:true,vy:0,yaw:Math.atan2(x-a,z-c),
      pitch:Math.atan2(b-h,Math.hypot(x-a,z-c))})
    preview.advance(0)
  },{from,aim})
  async function reset() {
    const clean=await page.evaluate(async()=>{
      const old=[...preview.debris]
      await preview.rebuild()
      preview.advance(12)
      return old.every(d=>!d.body.isValid())&&preview.debris.size===0&&!preview.impacts.length&&
        !preview.missing.size&&!preview.cuts.size&&!preview.supports.retained.size&&
        [...preview.buildingLoads.values()].every(g=>!g.failed.size)
    })
    assert(clean,'重建未清空')
  }
  const camera=await page.evaluate(({from,aim,full})=>{
    if(!full)return {from,aim}
    const axis=Math.abs(from[0])<Math.abs(from[2])?0:2
    const p=[...from],q=[...aim]
    q[1]=5
    for(let k=-5;k<=2;k++) {
      p[axis]=k*Math.sign(from[axis])
      p[1]=preview.ground(p[0],p[2])+1.64
      if(window.approach(preview.walk,p))return {from:p,aim:q}
    }
    throw Error('观察位不可达')
  },{...shots[0],full})
  await pose(camera)
  await advance(24)
  const pristine=await frame('完好')
  assert.equal(pristine.stats.bodies+pristine.fixed.missing+pristine.fixed.cut,0)
  const hits=[]
  async function strike(shot) {
    const tool=shot.tool??1
    await page.keyboard.press(tool===1?'Digit2':'Digit1')
    const path=await page.evaluate(from=>window.approach(preview.walk,from),shot.from)
    assert(path,'机位不可达 '+shot.from)
    await pose(shot)
    await advance(36)
    const tick=await page.evaluate(()=>preview.tick)
    await page.keyboard.press('KeyF')
    await advance(tool===1?1:4)
    const hit=await page.evaluate(()=>preview.lastStrike)
    assert(hit?.allowed&&hit.tick===tick+(tool===1?0:3)&&hit.id.startsWith(prefix),JSON.stringify({hit,shot}))
    hits.push({from:shot.from,aim:shot.aim,tool,path,hit})
    return hit
  }
  function state(id) {
    let first,roof=false,side=false,maxTilt=0,sum=0,weight=0,high=0,back=0
    for(const d of preview.debris)for(const b of d.boxes) {
      if(!b.id.startsWith(id+'/'))continue
      if(b.role==='wall'||b.role==='column')first??=b.id
      const m=d.matrix.elements
      const drop=b.y-(m[1]*b.x+m[5]*b.y+m[9]*b.z+m[13])
      if(b.role==='roof') {
        roof=true
        const v=b.width*b.height*b.depth
        weight+=v
        sum+=drop*v
      }
      if(b.role==='wall'&&b.y>5) {
        maxTilt=Math.max(maxTilt,Math.acos(Math.min(1,m[5]))*180/Math.PI)
        high=Math.max(high,drop)
        if(b.id.includes('/side/')) {side=true;back=Math.max(back,drop)}
      }
    }
    return {first,roof,side,maxTilt,roofDrop:sum/(weight||1),high,back}
  }
  let first
  for(const shot of shots) {
    await strike(shot)
    const nearby=await page.evaluate(prefix=>preview.blueprint.parts.filter(b=>b.id.startsWith('front/')&&
      !b.id.startsWith(prefix)&&preview.cuts.has(b.id)&&!preview.impacts.some(h=>h.id===b.id)),prefix)
    assert(!nearby.length,JSON.stringify({shot,nearby}))
    const s=await page.evaluate(state,id)
    first??=s.first
    if(s.roof)break
    if(full)await advance(24)
  }
  const start=await page.evaluate(state,id)
  assert(first&&start.roof===full&&(!full||start.side),JSON.stringify(start))
  await pose(camera)
  const initial=await page.evaluate(()=>preview.stats())
  await advance(full?35:16)
  const falling=await frame('运动')
  assert(falling.rubble.active&&falling.pixelsChanged>100)
  if(handling&&full) {
    await reset()
    await pose(camera)
    await advance(24)
    const rebuilt=await frame('中途重建')
    assert.deepEqual(rebuilt.fixed,pristine.fixed)
    assert(!rebuilt.stats.active&&!rebuilt.stats.bodies&&!rebuilt.stats.secondary)
    console.log('中途重建清除',falling.stats.bodies,'个刚体')
    check()
    return
  }
  const peaks=await page.evaluate(initial=>{
    const max={bodies:initial.bodies,active:initial.active,boxes:0,physicsMs:0,damageMs:0,meshMs:0}
    for(let n=0;n<600;n++) {
      const s=preview.stats()
      const boxes=[...preview.debris].reduce((a,d)=>a+d.boxes.length,0)
      for(const [k,v] of Object.entries({active:s.active,bodies:s.bodies,boxes,meshMs:s.meshMs,
        physicsMs:s.timings.physics,damageMs:s.timings.damage}))max[k]=Math.max(max[k],v)
      if(!s.active)return max
      preview.advance(10)
    }
    throw Error('6000 步仍未停稳 '+JSON.stringify(max))
  },initial)
  const rest=await page.evaluate(state,id)
  const settled=await frame('停稳')
  assert(settled.pixelsChanged>100&&settled.rubble.bodies>0&&!settled.rubble.active)
  const impacts=await page.evaluate(()=>preview.impacts)
  const adjacent=impacts.filter(h=>h.id.startsWith('front/')&&!h.id.startsWith(prefix))
  const untraced=await page.evaluate(prefix=>[...preview.cuts.keys()].filter(k=>k.startsWith('front/')&&
    !k.startsWith(prefix)&&!preview.impacts.some(h=>h.id===k)),prefix)
  assert.deepEqual(untraced,[])
  console.log(id,name,'峰值',peaks.bodies,'停稳步',settled.tick,'屋顶下降',rest.roofDrop.toFixed(2),
    '背墙下降',rest.back.toFixed(2),'倾角',rest.maxTilt.toFixed(1),'邻楼击伤',adjacent.length)
  if(full)assert(rest.roofDrop>.5&&rest.high>.5&&rest.back>.5,JSON.stringify(rest))
  const again=await page.evaluate(({id,from})=>window.findDebris(id,from,window.approach),{id,from:shots[0].from})
  assert(again?.passage,'停稳后没有可达复击点')
  if(handling) {
    await pose(again)
    await advance(30)
    const position=()=>page.evaluate(serial=>{
      const piece=[...preview.debris].find(d=>d.serial===serial)
      return {p:piece.worldCenter.toArray(),span:piece.span,held:preview.stats().held}
    },again.hit.serial)
    const old=await position()
    assert(old.span<=2.85)
    await page.keyboard.press('Digit3')
    await page.keyboard.down('KeyF')
    await advance(5)
    assert((await position()).held)
    await page.evaluate(()=>{preview.player.pitch=.12;preview.player.yaw+=.65;preview.advance(60)})
    const moved=await position()
    const distance=Math.hypot(...old.p.map((n,i)=>moved.p[i]-n))
    assert(moved.held&&distance>1)
    await page.keyboard.up('KeyF')
    await advance(180)
    assert(!(await position()).held)
    console.log('夹取',again.hit.id,old.span,'米，搬动',distance,'米')
    await reset()
    check()
    return
  }
  const volume=key=>page.evaluate(key=>{
    let v=0
    for(const d of preview.debris)for(const b of d.boxes)if(b.id===key)v+=b.width*b.height*b.depth
    return v
  },key)
  const before=await volume(again.hit.id)
  const second=await strike(again)
  assert(second.kind==='debris'&&second.id===again.hit.id)
  const after=await volume(second.id)
  assert(after<before-1e-8,'复击没有减材')
  const spread=await page.evaluate(prefix=>[...preview.cuts.keys()].filter(k=>k.startsWith('front/')&&
    !k.startsWith(prefix)&&!preview.impacts.some(h=>h.id===k)),prefix)
  assert.deepEqual(spread,[],'复击波及邻楼')
  await reset()
  await pose(camera)
  await advance(24)
  const rebuilt=await frame('重建')
  assert.deepEqual(rebuilt.fixed,pristine.fixed)
  assert.equal(rebuilt.rubble.boxes,0)
  check()
  return finish({hits,first,start,rest,peaks,impacts,again:{...again,before,after},clean:true})
}

try {
  const game=await streetPage(browser,{steps:true,low:true,width:960,height:540,webgl:process.argv.includes('--webgl')})
  const {page}=game
  await page.evaluate('window.approach='+verifyApproach.toString())
  await page.evaluate('window.findDebris='+probe.toString())
  const jobs=await page.evaluate('Array.from(preview.buildingLoads.keys(),id=>[id,('+routes.toString()+')(preview.blueprint.parts,id)])')
  assert.equal(jobs.length,20)
  const failed=[]
  for(const [id,paths] of jobs) {
    if(handling&&id!=='front/b127667-v1')continue
    if(filter.length&&!filter.includes(id.slice(7,-3)))continue
    for(const name of ['local','full']) {
      if(process.argv.includes('--full')&&name==='local')continue
      console.log('实击',id,name)
      try {await run(game,id,name,paths[name])}
      catch(error) {
        failed.push([id,name,error.message])
        console.error(id,name,error.message)
        await page.evaluate(async()=>{await preview.rebuild();preview.advance(12)})
      }
    }
  }
  assert.deepEqual(failed,[])
} finally {await browser.close()}
