import assert from 'node:assert/strict'
import {launch,streetPage} from './browser.mjs'
import {routes} from './collapse-routes.mjs'
import {nextLeg} from './collapse-walk.mjs'
import {coreShot} from './collapse-core.mjs'
import {probe} from './collapse-probe.mjs'
import {evidence} from './collapse-evidence.mjs'
import {backup,checkRebuild} from './collapse-save.mjs'
import {checkControls} from './collapse-controls.mjs'

const dir=process.argv.includes('--record')?'docs/nyc/collapse':'checks/collapse'
const filter=process.argv.slice(2).filter(a=>/^\d+$/.test(a))
const handling=process.argv.includes('--handling')
const controls=process.argv.includes('--controls')
const coreHeight=Number(process.argv.find(a=>a.startsWith('--core-height='))?.split('=')[1]??1.6)
assert(coreHeight>=.6&&coreHeight<=2.4)
assert(!controls||(!handling&&!filter.length&&!process.argv.includes('--record')),'--controls 独立复测 127667 整楼')
assert(!handling||!process.argv.includes('--record'))
const browser=await launch()

// 规划器使用精确位移复现破坏现场。--controls 在失稳后切到真实页面输入。
async function run({page,check},id,name,shots,hz) {
  const full=name==='full',prefix=id+'/'
  const {frame,finish}=await evidence(page,id,name,dir)
  const advance=n=>page.evaluate(n=>preview.advance(n),n)
  const pose=({from,aim})=>page.evaluate(({from,aim:[a,b,c]})=>{
    const {player:p,walk,tick}=preview
    for(let retry=0;retry<6;retry++) {
      const axes=window.nextLeg(walk,p,from)
      if(!axes && !(Math.hypot(p.x-from[0],p.z-from[2])<.15&&walk.safe(p))) {
        if(preview.stats().active) {preview.advance(30);continue}
        throw Error('不能从 '+[p.x,p.y,p.z]+' 走到 '+from)
      }
      if(!axes?.length) {
        p.yaw=Math.atan2(p.x-a,p.z-c)
        p.pitch=Math.atan2(b-p.y-1.64,Math.hypot(p.x-a,p.z-c))
        return [tick,preview.tick]
      }
      preview.advance(axes.length,axes)
    }
    throw Error('行走受阻 '+from)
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
  const camera=shots[0]
  await pose(camera)
  await advance(24)
  const pristine=await frame('完好')
  assert.equal(pristine.stats.bodies+pristine.fixed.missing+pristine.fixed.cut,0)
  const hits=[]
  async function strike(shot) {
    const tool=shot.tool??1
    await page.keyboard.press(tool===1?'Digit2':'Digit1')
    const path=await pose(shot)
    await advance(36)
    const {tick,from}=await page.evaluate(()=>{
      const {player:p,tick}=preview
      return {tick,from:[p.x,p.y+1.64,p.z]}
    })
    await page.keyboard.down('KeyF')
    try {await advance(tool===1?1:4)}
    finally {await page.keyboard.up('KeyF')}
    const hit=await page.evaluate(()=>preview.lastStrike)
    assert(hit?.allowed&&hit.tick===tick+(tool===1?0:3)&&hit.id.startsWith(prefix),JSON.stringify({hit,shot}))
    hits.push({from,aim:shot.aim,tool,path,hit})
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
  for(let i=0;i<shots.length+(full?16:0);i++) {
    const shot=shots[i]??await page.evaluate(({id,coreHeight})=>window.coreShot(id,window.nextLeg,coreHeight),{id,coreHeight})
    assert(shot,'无可达的内柱或破口')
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
  if(controls) {
    const result=await checkControls(page,hz)
    check()
    return result
  }
  const initial=await page.evaluate(()=>preview.stats())
  if(full)await page.evaluate(([x,,z])=>{
    const p=preview.player
    p.yaw=Math.atan2(x-p.x,z-p.z)
    p.pitch=.45
    preview.advance(35,Array(35).fill([0,-1]))
  },camera.from)
  else await advance(16)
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
    for(let n=0;n<1200;n++) {
      const s=preview.stats()
      const boxes=[...preview.debris].reduce((a,d)=>a+d.boxes.length,0)
      for(const [k,v] of Object.entries({active:s.active,bodies:s.bodies,boxes,meshMs:s.meshMs,
        physicsMs:s.timings.physics,damageMs:s.timings.damage}))max[k]=Math.max(max[k],v)
      if(!s.active&&s.stable)return max
      preview.advance(10)
    }
    const active=[...preview.debris].filter(d=>!d.body.isSleeping()&&!d.body.isFixed())
    throw Error('12000 步仍未停稳 '+JSON.stringify({max,n:active.length,
      pieces:active.slice(0,4).map(d=>[d.boxes[0].id,d.serial,d.quiet,d.age,d.span,d.level,d.boxes.length,
        d.worldCenter.toArray(),d.velocity.length(),d.body.collider(0).friction()])}))
  },initial)
  const rest=await page.evaluate(state,id)
  const settled=await frame('停稳')
  assert(settled.pixelsChanged>100&&settled.rubble.bodies>0&&!settled.rubble.active)
  const saved=handling?null:await backup(page,settled)
  const impacts=await page.evaluate(()=>preview.impacts)
  const adjacent=impacts.filter(h=>h.id.startsWith('front/')&&!h.id.startsWith(prefix))
  const untraced=await page.evaluate(prefix=>[...preview.cuts.keys()].filter(k=>k.startsWith('front/')&&
    !k.startsWith(prefix)&&!preview.impacts.some(h=>h.id===k)),prefix)
  assert.deepEqual(untraced,[])
  console.log(id,name,'峰值',peaks.bodies,'停稳步',settled.tick,'屋顶下降',rest.roofDrop.toFixed(2),
    '背墙下降',rest.back.toFixed(2),'倾角',rest.maxTilt.toFixed(1),'邻楼击伤',adjacent.length)
  if(full)assert(rest.roofDrop>.5,JSON.stringify(rest))
  const again=await page.evaluate(({id,from,direct})=>window.findDebris(id,from,
    (walk,eye)=>window.nextLeg(walk,preview.player,eye,0,160),direct),
    {id,from:shots[0].from,direct:process.argv.includes('--direct')})
  assert(again?.passage,'停稳后没有可达复击点 '+JSON.stringify({player:settled.player,again}))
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
  assert(after<before-1e-8,'复击没有减材 '+JSON.stringify({again,second,before,after}))
  const spread=await page.evaluate(prefix=>[...preview.cuts.keys()].filter(k=>k.startsWith('front/')&&
    !k.startsWith(prefix)&&!preview.impacts.some(h=>h.id===k)),prefix)
  assert.deepEqual(spread,[],'复击波及邻楼')
  const track=await page.evaluate(()=>preview.track)
  const save=await checkRebuild(page,saved,reset)
  await pose(camera)
  await advance(24)
  const rebuilt=await frame('重建')
  assert.deepEqual(rebuilt.fixed,pristine.fixed)
  assert.equal(rebuilt.rubble.boxes,0)
  check()
  return finish({hits,track,first,start,rest,peaks,impacts,again:{...again,before,after},save,clean:true})
}

try {
  const open=()=>streetPage(browser,{steps:true,low:true,width:960,height:540,webgl:process.argv.includes('--webgl')})
  const {page}=await open()
  const jobs=await page.evaluate('Array.from(preview.buildingLoads.keys(),id=>[id,('+routes.toString()+')(preview.blueprint.parts,id)])')
  await page.context().close()
  assert.equal(jobs.length,20)
  const failed=[]
  const runs=controls?[['full',60],['full',30],['full',10]]:[['local'],['full']]
  let reference
  for(const [id,paths] of jobs) {
    if((handling||controls)&&id!=='front/b127667-v1')continue
    if(filter.length&&!filter.includes(id.slice(7,-3)))continue
    for(const [name,hz] of runs) {
      if(process.argv.includes('--full')&&name==='local')continue
      console.log('实击',id,name)
      // 每条路线使用独立的临时上下文，前一轮手动备份和重建前进度不能带入下一轮。
      const game=await open()
      const {page}=game
      try {
        assert(await page.locator('#save-restore').isDisabled()&&await page.locator('#save-undo').isDisabled())
        await page.evaluate('window.nextLeg='+nextLeg.toString())
        await page.evaluate('window.coreShot='+coreShot.toString())
        await page.evaluate('window.findDebris='+probe.toString())
        const result=await run(game,id,name,paths[name],hz)
        if(controls) {
          reference??=result
          assert.deepEqual(result,reference,hz+' Hz 的轨迹或落锤与 60 Hz 不一致')
        }
      }
      catch(error) {
        const label=hz?name+' '+hz+' Hz':name
        failed.push([id,label,error.message])
        console.error(id,label,error.message)
      } finally {await page.context().close()}
    }
  }
  assert.deepEqual(failed,[])
  if(controls)assert(reference,'未执行真人输入路线')
} finally {await browser.close()}
