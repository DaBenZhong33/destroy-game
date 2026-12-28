import assert from 'node:assert/strict'
import structures from '../../data/nyc/structure.json' with {type:'json'}
import {routes} from './collapse-routes.mjs'
import {nextLeg} from './collapse-walk.mjs'
import {coreShot} from './collapse-core.mjs'
import {probe} from './collapse-probe.mjs'
import {backup,checkRebuild} from './collapse-save.mjs'
import {isolated,record} from './recovery-session.mjs'
import {compare,inspect,verifyDamage} from './recovery-state.mjs'
import {protocol} from './load-route.mjs'

const original=process.argv.includes('--original')
const traceSource=process.argv.find(a=>a.startsWith('--trace-source='))?.split('=')[1]

async function setup(page) {
  for(const [name,fn] of Object.entries({routes,nextLeg,coreShot,probe}))await page.evaluate('window.'+name+'='+fn.toString())
}
const advance=(page,n)=>page.evaluate(n=>preview.advance(n),n)
const pose=(page,shot)=>page.evaluate(({from,aim:[x,y,z]})=>{
  const {walk,player:p}=preview
  for(let i=0;i<6;i++) {
    const axes=window.nextLeg(walk,p,from)
    if(!axes&&!(Math.hypot(p.x-from[0],p.z-from[2])<.15&&walk.safe(p))) {
      if(preview.stats().active) {preview.advance(30);continue}
      break
    }
    if(!axes?.length) {
      p.yaw=Math.atan2(p.x-x,p.z-z)
      p.pitch=Math.atan2(y-p.y-1.64,Math.hypot(p.x-x,p.z-z))
      return
    }
    preview.advance(axes.length,axes)
  }
  throw Error('行走受阻 '+from)
},shot)

async function strike(page,id,shot) {
  const resonance=shot.tool!==0
  await page.keyboard.press(resonance?'Digit2':'Digit1')
  await pose(page,shot)
  await advance(page,36)
  const tick=await page.evaluate(()=>preview.tick)
  await page.keyboard.down('KeyF')
  try {await advance(page,resonance?1:4)}
  finally {await page.keyboard.up('KeyF')}
  const hit=await page.evaluate(()=>preview.lastStrike)
  assert(hit?.allowed&&hit.tick===tick+(resonance?0:3)&&hit.id.startsWith(id+'/'),JSON.stringify({shot,hit}))
  return hit
}

const settle=(page,source)=>page.evaluate(source=>{
  const changes=[],last=new Map()
  for(let n=0;n<=12000;n+=10) {
    const {stable,active}=preview.stats()
    if(source)for(const d of preview.debris) {
      const i=d.boxes.findIndex(b=>b.id===source)
      if(i<0)continue
      const c=d.body.collider(i)
      const friction=c.friction(),rule=c.frictionCombineRule()
      const moving=!d.body.isFixed()&&!d.body.isSleeping()
      const key=[friction,rule,moving].join('/')
      if(last.get(d.serial)===key)continue
      last.set(d.serial,key)
      changes.push({steps:n,active,serial:d.serial,friction,rule,moving})
    }
    if(!active&&stable)return {tick:preview.tick,steps:n,changes}
    if(n<12000)preview.advance(10)
  }
  const {active,bodies}=preview.stats()
  const moving=[...preview.debris].filter(d=>!d.body.isFixed()&&!d.body.isSleeping())
    .slice(0,8).map(d=>({serial:d.serial,id:d.boxes[0].id,level:d.level,position:d.body.translation()}))
  throw Error('12000 步未停稳 '+JSON.stringify({active,bodies,grounded:preview.player.grounded,
    safe:preview.walk.safe(preview.player),moving}))
},source)

async function damage(page,id,route,height) {
  const full=route==='full'
  const shots=await page.evaluate(({id,route})=>window.routes(preview.blueprint.parts,id)[route],{id,route})
  const hits=[]
  await pose(page,shots[0])
  await advance(page,24)
  for(let i=0;i<shots.length+(full?16:0);i++) {
    const shot=shots[i]??await page.evaluate(({id,height})=>window.coreShot(id,window.nextLeg,height),{id,height})
    assert(shot,'无可达的内柱或破口')
    const hit=await strike(page,id,shot)
    hits.push({from:shot.from,aim:shot.aim,tool:shot.tool,tick:hit.tick,id:hit.id})
    const roof=await page.evaluate(id=>[...preview.debris].some(d=>d.boxes.some(
      b=>b.id.startsWith(id+'/')&&b.role==='roof')),id)
    if(roof)break
    if(full)await advance(page,24)
  }
  if(full)await page.evaluate(([x,,z])=>{
    const p=preview.player
    p.yaw=Math.atan2(x-p.x,z-p.z)
    p.pitch=.45
    preview.advance(35,Array(35).fill([0,-1]))
  },shots[0].from)
  else await advance(page,16)
  return hits
}

async function target(page,id,from,direct) {
  const shot=await page.evaluate(({id,from,direct})=>window.probe(id,from,
    (walk,eye)=>window.nextLeg(walk,preview.player,eye,0,160),direct),{id,from,direct})
  assert(shot?.passage,'找不到可达残骸和通行探针')
  return shot
}

async function resume(page,id,shot) {
  const volume=()=>page.evaluate(key=>{
    let v=0
    for(const d of preview.debris)for(const b of d.boxes)if(b.id===key)v+=b.width*b.height*b.depth
    return v
  },shot.hit.id)
  const before=await volume()
  const hit=await strike(page,id,shot)
  assert.equal(hit.kind,'debris')
  assert.equal(hit.id,shot.hit.id)
  const after=await volume()
  assert(after<before-1e-8,'复击没有减材 '+JSON.stringify({hit,before,after}))
  return {id:hit.id,from:shot.from,aim:shot.aim,tool:shot.tool,before,after}
}

async function reset(page) {
  assert(await page.evaluate(async()=>{
    const old=[...preview.debris]
    await preview.rebuild()
    preview.advance(12)
    return old.every(d=>!d.body.isValid())&&!preview.debris.size&&!preview.impacts.length&&
      !preview.missing.size&&!preview.cuts.size&&!preview.supports.retained.size&&!preview.marks.size
  }),'重建未清空')
}

// 复用公共双楼瞄点和错峰步号；只回放实击，不进入性能采样入口。
async function overlap(page) {
  const hits=[]
  const shots=protocol.routes.flatMap(({id,shots},i)=>shots.map(({from,aim},k)=>({
    tick:protocol.times[k]+protocol.offset*i,id,from,aim,
  }))).sort((a,b)=>a.tick-b.tick)
  await page.keyboard.press('Digit2')
  for(const shot of shots) {
    await page.evaluate(({from:[x,y,z],aim:[a,h,c],tick})=>{
      if(tick>preview.tick)preview.advance(tick-preview.tick)
      Object.assign(preview.player,{x,y:y-1.64,z,yaw:Math.atan2(x-a,z-c),
        pitch:Math.atan2(h-y,Math.hypot(x-a,z-c)),vy:0,grounded:true})
    },shot)
    await page.keyboard.down('KeyF')
    try {await advance(page,1)}
    finally {await page.keyboard.up('KeyF')}
    const hit=await page.evaluate(()=>preview.lastStrike)
    assert(hit?.allowed&&hit.tick===shot.tick&&hit.id.startsWith(shot.id+'/'))
    hits.push({...shot,source:hit.id})
  }
  assert(await page.evaluate(ids=>{
    for(let n=0;n<300;n++) {
      const moving=[...preview.debris].filter(d=>!d.body.isFixed()&&!d.body.isSleeping())
      if(ids.every(id=>moving.some(d=>d.boxes.some(b=>b.role==='roof'&&b.id.startsWith(id+'/')))))return true
      preview.advance(1)
    }
    return false
  },protocol.routes.map(r=>r.id)),'没有两栋屋顶同时运动')
  return hits
}

async function run(boot,{id:key,inventory},route) {
  const id='front/'+key,full=route==='full'
  const multi=route==='overlap'
  const other=protocol.routes[0].id
  const secondary=page=>page.evaluate(inspect,{id:other,inventory:structures.find(b=>'front/'+b.id===other).inventory})
  const neighbour=page=>page.evaluate(id=>{
    let volume=0
    for(const d of preview.debris)for(const b of d.boxes)if(b.id.startsWith(id+'/'))volume+=b.width*b.height*b.depth
    return volume
  },other)
  const number=key.slice(1,-3)
  const standard=({28458:2.4,455579:original?2:1.8,510185:.6})[number]??1.6
  const height=full?Number(process.argv.find(a=>a.startsWith('--height='))?.split('=')[1]??standard):1.6
  assert(height>=.6&&height<=2.4)
  const direct=full&&(number==='15298'||(!original&&number==='382407')||process.argv.includes('--direct'))
  const source=traceSource&&id+'/'+traceSource
  const state=(page,settled=false)=>page.evaluate(inspect,{id,inventory,settled,source})
  const {pristine,hits,before,save,shot,second,settled}=await boot(async page=>{
    await setup(page)
    assert(await page.locator('#save-restore').isDisabled())
    const pristine=await state(page)
    const hits=multi?await overlap(page):await damage(page,id,route,height)
    const settled=await settle(page,source)
    const before=await state(page,true)
    if(source)assert(before.trace.length,'指定来源无残骸：'+source)
    const second=multi?await secondary(page):undefined
    if(multi) {
      // 公共双楼路线只验屋顶下降与来源；四类分项仍记录，不当作逐栋整楼通过。
      for(const state of [before,second])assert(state.drops.roof>1&&state.summary.upper===0)
    } else verifyDamage(before,id,full)
    const save=await backup(page,settled)
    const shot=await target(page,id,hits[multi?1:0].from,direct)
    return {pristine,hits,before,save,shot,second,settled}
  })
  return boot(async page=>{
    assert.equal(await page.locator('#save-message').textContent(),'已恢复上次进度')
    assert(await page.locator('#save-restore').isEnabled())
    await setup(page)
    const after=await state(page)
    const errors=compare(before,after)
    const again=await target(page,id,hits[multi?1:0].from,direct)
    assert.equal(again.hit.id,shot.hit.id)
    assert.deepEqual(again.passage,shot.passage)
    let adjacent
    if(multi) {
      compare(second,await secondary(page))
      adjacent={id:other,drops:second.drops,before:await neighbour(page)}
    }
    const continued=await resume(page,id,again)
    if(multi) {
      adjacent.after=await neighbour(page)
      assert.equal(adjacent.after,adjacent.before)
    }
    const rebuilt=await checkRebuild(page,save,()=>reset(page))
    compare(pristine,await state(page))
    return {id,route,height,direct,hits,settled,save:rebuilt,drops:before.drops,
      trace:source?{source,before:before.trace,after:after.trace}:undefined,
      rooted:before.rooted,before:before.summary,after:after.summary,errors,passage:shot.passage,continued,adjacent}
  })
}

const multi=process.argv.includes('--multi')
const ids=multi?[protocol.routes[1].id.slice(7,-3)]:process.argv.slice(2).filter(a=>/^\d+$/.test(a))
const jobs=structures.filter(b=>!ids.length||ids.includes(b.id.slice(1,-3)))
assert.equal(jobs.length,ids.length||20)
const failures=[]
for(const building of jobs)for(const route of multi?['overlap']:['local','full']) {
  if(process.argv.includes('--full')&&route!=='full')continue
  if(process.argv.includes('--local')&&route!=='local')continue
  const height=process.argv.find(a=>a.startsWith('--height='))
  const variant=height?'-height-'+Number(height.slice(9)):process.argv.includes('--direct')?'-direct':''
  const name=building.id+'-'+route+(original?'-original':'')+variant+(traceSource?'-trace':'')
  console.log('恢复',name)
  try {
    const result=await isolated(boot=>run(boot,building,route))
    await record(name,result)
    console.log('通过',name,result.save.bodies,result.before.boxes)
  } catch(e) {
    console.error(name,e.stack?.slice(0,1800))
    await record(name,{failed:e.message.slice(0,1800)})
    failures.push(name)
  }
}
assert.deepEqual(failures,[])
