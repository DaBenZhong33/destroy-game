import assert from 'node:assert/strict'
import {PNG} from 'pngjs'
import {launch,streetPage} from './nyc/browser.mjs'
import {template} from '../src/game/interior/identity.ts'

const room=template+'/b127667-v1/2/room/1/'
const browser=await launch()
try {
  const webgl=process.argv.includes('--webgl')
  const {page,check,name}=await streetPage(browser,{steps:true,webgl,width:webgl?390:1280,height:webgl?844:720})
  const advance=n=>page.evaluate(n=>preview.advance(n),n)
  const loads=await page.evaluateHandle(()=>preview.buildingLoads.get('front/b127667-v1'))
  const capture=async()=>PNG.sync.read(await page.locator('canvas').first().screenshot())
  const aim=(from,at)=>page.evaluate(({from:[x,y,z],at:[u,v,w]})=>{
    const p=preview.player
    Object.assign(p,{x,y,z,yaw:Math.atan2(x-u,z-w),pitch:Math.atan2(v-y-1.64,Math.hypot(x-u,z-w)),grounded:true,vy:0})
    preview.advance(2)
    if(!preview.walk.safe(p)) throw new Error('测试机位不可站立 '+JSON.stringify(p))
    return preview.target()
  },{from,at})
  async function fire(tool='hammer') {
    await page.keyboard.press(tool==='pulse'?'2':'1')
    if(tool==='fine') await page.mouse.click(170,200,{button:'right'})
    else await page.keyboard.press('f')
    await advance(tool==='pulse'?1:4)
    check()
    return page.evaluate(()=>preview.target())
  }
  const volume=id=>page.evaluate(id=>{
    let sum=0
    for(const d of preview.debris) for(const b of d.boxes) if(b.id===id) sum+=b.width*b.height*b.depth
    return sum
  },id)
  const start=[21.168,3.8,-40.85]
  const print=room+'print/1'
  assert.equal((await aim(start,[21.168,5.36,-38.6605])).id,print)
  const intact=await capture()
  assert.equal((await fire('fine')).id,room+'wall/2')
  const loss=await page.evaluate(id=>{
    const sum=boxes=>boxes.reduce((v,b)=>v+b.width*b.height*b.depth,0)
    const original=preview.blueprint.parts.find(p=>p.id===id)
    const pieces=preview.remnants.get(id)
    return {lost:sum([original])-sum(pieces),colors:new Set(pieces.flatMap(p=>p.pixels.map(b=>b.color))).size}
  },print)
  assert(Math.abs(loss.lost-.1*.1*.01)<1e-9 && loss.colors>6)
  await fire()
  assert(await page.evaluate(id=>preview.cuts.has(id),room+'wall/2'))
  console.log(name,'挂画单格穿透、后墙实击',loss)

  // 房门避让可能使沙发与电视换边；从当前电视玻璃的实际朝向选正面站位。
  const tv=await page.evaluate(room=>{
    const glass=preview.blueprint.parts.find(p=>p.id===room+'tvStand/1/tv/glass')
    const back=preview.blueprint.parts.find(p=>p.id===room+'tvStand/1/tv/case')
    const axis=glass.width<glass.depth?'x':'z',sign=Math.sign(glass[axis]-back[axis])
    const base=preview.blueprint.parts.find(p=>p.id===room+'flooring')
    const y=base.y+base.height/2,at=[glass.x,glass.y,glass.z]
    // 屏幕中心恰落在偶数列的接缝；向旁侧偏 4 cm，检验一个格子穿透后的机壳。
    at[axis==='x'?2:0]+=.04
    for(const distance of [.95,1.2,.75,.6,1.5]) {
      const p={x:at[0],y,z:at[2]}
      p[axis]+=sign*distance
      if(preview.walk.safe(p)&&preview.aim([p.x,y+1.64,p.z],at,0)?.id===glass.id)
        return {from:[p.x,y,p.z],at}
    }
  },room)
  assert(tv,'当前起居室没有可站立且先命中电视玻璃的正面机位')
  for(const [part,target,behind] of [
    ['flooring',[20.55,3.8,-39.87],'front/b127667-v1/slab/'],
    ['ceiling',[20.55,6.9785,-39.87],'front/b127667-v1/slab/'],
    ['tvStand/1/tv/glass',tv.at,room+'tvStand/1/tv/case'],
  ]) {
    const hit=await aim(part.startsWith('tv')?tv.from:start,target)
    assert.equal(hit.id,room+part)
    const next=await fire('fine')
    assert(next.id.startsWith(behind),part+' 穿透后误中 '+next.id)
  }

  const plant=room+'plant/3/',crown=plant+'crown'
  const planter=await page.evaluate(({plant,room})=>{
    const trunk=preview.blueprint.parts.find(p=>p.id===plant+'trunk')
    const base=preview.blueprint.parts.find(p=>p.id===room+'flooring')
    return {from:[trunk.x,base.y+base.height/2,trunk.z+1.3],
      at:[trunk.x,trunk.y-trunk.height/2+.073,trunk.z]}
  },{plant,room})
  const right=planter.from
  const trunk=await aim(right,planter.at)
  assert.equal(trunk.id,plant+'trunk')
  await fire()
  assert(await page.evaluate(id=>preview.missing.has(id)&&!preview.surfaces.some(p=>p.id===id),crown))
  const before=await volume(crown)
  assert(before>0)
  await advance(150)
  const pos=await page.evaluate(id=>{
    for(const piece of preview.debris) {
      const b=piece.boxes.find(q=>q.id===id)
      if(b) return piece.center.clone().copy(b).applyMatrix4(piece.matrix).toArray()
    }
  },crown)
  console.log(name,'失托后位置',pos)
  assert(pos[1]<4.7)
  const hit=await aim(right,pos)
  assert.equal(hit.kind,'debris')
  const old=await volume(hit.id)
  await fire()
  assert(await volume(hit.id)<old)
  assert(await page.evaluate(old=>!!old&&old===preview.buildingLoads.get('front/b127667-v1')&&
    ![...preview.cuts.keys(),...preview.missing].some(id=>id.startsWith('front/')),loads))
  await loads.dispose()
  console.log(name,'残骸复击',hit.id)

  // 留开新门扇和盆栽的占地，从同一面隔墙的左侧检验破口。
  const outside=[19.6,3.78,-42],wall=[19.6,5.03,-41.2505]
  const cross=()=>page.evaluate(()=>{
    const p=preview.player
    p.yaw=Math.PI
    for(let i=0;i<32;i++) preview.walk(p,0,1,.04,false,1/60)
    return {x:p.x,y:p.y,z:p.z}
  })
  assert.equal((await aim(outside,wall)).id,room+'wall/3')
  assert((await cross()).z<-41.5)
  await aim(outside,wall)
  const through=await fire('pulse')
  assert.notEqual(through?.id,room+'wall/3')
  const inside=await cross()
  console.log(name,'穿过隔墙缺口',inside)
  assert(inside.z>-41)
  await advance(8)
  const broken=await capture()
  for(const frame of [intact,broken]) {
    const colors=new Set()
    for(let i=0;i<frame.data.length;i+=124) colors.add(frame.data.readUInt32LE(i))
    assert(colors.size>90,'室内画布为空')
  }
  assert(!intact.data.equals(broken.data))
  check()
} finally {await browser.close()}
