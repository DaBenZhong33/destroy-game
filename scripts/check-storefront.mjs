import assert from 'node:assert/strict'
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises'
import {PNG} from 'pngjs'
import {samples} from './interior/samples.mjs'
import {buildInteriorPlans} from '../src/game/interior/assembly.ts'
import {launch,streetPage} from './nyc/browser.mjs'

await mkdir('checks',{recursive:true})
const folder=await mkdtemp('checks/storefront-')
const floors=buildInteriorPlans(samples()).floors
const browser=await launch()
const evidence=[]
try {
  const webgl=process.argv.includes('--webgl')
  const {page,check,name}=await streetPage(browser,{steps:true,webgl,width:webgl?390:1280,height:webgl?844:720})
  const capture=async label=>{
    const path=folder+'/'+name+'-'+label+'.png'
    const pixels=PNG.sync.read(await page.locator('canvas').first().screenshot({path}))
    const colors=new Set()
    for(let i=0;i<pixels.data.length;i+=124)colors.add(pixels.data.readUInt32LE(i))
    assert(colors.size>90,label+' 画布为空')
    return path
  }
  const aim=(from,at)=>page.evaluate(({from:[x,y,z],at:[u,v,w]})=>{
    const p=preview.player
    Object.assign(p,{x,y,z,yaw:Math.atan2(x-u,z-w),pitch:0,grounded:true,vy:0})
    if(!preview.walk.safe(p))throw new Error('店面检查机位不可站立 '+JSON.stringify(p))
    // 脚下饰面和眼高平滑先稳定，再瞄准，避免精凿孔与检查射线偏开一厘米。
    preview.advance(24)
    p.pitch=Math.atan2(v-p.y-1.64,Math.hypot(p.x-u,p.z-w))
    preview.advance(2)
    return preview.target()
  },{from,at})
  const fire=async()=>{
    await page.keyboard.press('1')
    await page.mouse.click(170,200,{button:'right'})
    await page.evaluate(()=>preview.advance(4))
    check()
  }
  for(const building of ['b127667-v1','b1158170-v1']) {
    const floor=floors.find(f=>f.building===building&&f.level===1)
    assert.equal(floor.use,'shop')
    const entry=floor.entryRoutes[0]
    const distance=Math.hypot(entry.outside.x-entry.inside.x,entry.outside.z-entry.inside.z)
    const normal={x:(entry.outside.x-entry.inside.x)/distance,z:(entry.outside.z-entry.inside.z)/distance}
    const street={x:entry.outside.x+normal.x*.6,z:entry.outside.z+normal.z*.6}
    const ground=await page.evaluate(p=>preview.ground(p.x,p.z),street)
    await aim([street.x,ground,street.z],[entry.inside.x,1.8,entry.inside.z])
    const entrance=await capture(building+'-入口')
    const prefix=entry.source.slice(0,entry.source.lastIndexOf('/')+1)
    const pane=await page.evaluate(({prefix,normal,items})=>{
      const furnishing=p=>items.find(item=>p.id.startsWith(item.id+'/'))
      const furniture=preview.blueprint.parts.filter(furnishing)
      const choices=[]
      for(const part of preview.blueprint.parts.filter(p=>p.id.startsWith(prefix)&&p.role==='window'&&p.material==='glass'&&p.y<3)) {
        const x=part.x+normal.x*.95,z=part.z+normal.z*.95,y=preview.ground(x,z)
        if(!preview.walk.safe({x,y,z}))continue
        const targets=furniture.toSorted((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))
        const seen=new Set()
        for(const target of targets) {
          const at=[target.x,target.y,target.z],from=[x,y+1.64,z]
          const hit=preview.aim(from,at,1)
          if(hit?.id!==part.id)continue
          const distance=Math.hypot(at[0]-x,at[1]-from[1],at[2]-z)
          const direction=at.map((v,i)=>(v-from[i])/distance)
          const behind=[hit.point.x,hit.point.y,hit.point.z].map((v,i)=>v+direction[i]*.12)
          const interior=preview.aim(behind,at,1)
          const item=interior&&furnishing(interior)
          if(!item||seen.has(item.id))continue
          seen.add(item.id)
          const cx=(item.bounds.x0+item.bounds.x1)/2,cz=(item.bounds.z0+item.bounds.z1)/2
          const fx=(item.access.x0+item.access.x1)/2-cx,fz=(item.access.z0+item.access.z1)/2-cz
          const facing=(x-cx)*fx+(z-cz)*fz>0
          const rank=['shelf','bookcase'].includes(item.model)?0:item.model==='checkout'?1:item.model==='cooler'?2:3
          choices.push({id:part.id,from:[x,y,z],at,furniture:interior.id,
            score:(facing?0:100)+rank*10+distance})
        }
      }
      return choices.toSorted((a,b)=>a.score-b.score)[0]
    },{prefix,normal,items:floor.items})
    assert(pane,building+' 橱窗后看不到任何登记的真实商铺陈设')
    assert.equal((await aim(pane.from,pane.at))?.id,pane.id)
    const intact=await capture(building+'-橱窗内景')
    let broken, strikes=0
    for(;strikes<8;strikes++) {
      await fire()
      broken=await page.evaluate(({id})=>({
        changed:preview.cuts.has(id)||preview.missing.has(id),
        hit:preview.target(1),
      }),pane)
      if(broken.hit?.id!==pane.id) {strikes++;break}
    }
    assert(broken.changed,building+' 橱窗受击后没有记录损坏')
    assert.notEqual(broken.hit?.id,pane.id,building+' 橱窗破口仍挡住原射线')
    assert(floor.items.some(item=>broken.hit?.id.startsWith(item.id+'/')),
      building+' 橱窗破口后的视线没有命中真实陈设 '+JSON.stringify(broken.hit))
    const after=await capture(building+'-橱窗破口')
    await aim([entry.inside.x,floor.base,entry.inside.z],
      [entry.inside.x-normal.x*4,floor.base+1.5,entry.inside.z-normal.z*4])
    const interior=await capture(building+'-入店')
    const shop=floor.shopAccess.find(shop=>shop.entrance===entry.source)
    assert(shop?.path.length,building+' 缺少入口至营业区的实际路线')
    const pose=await page.evaluate(path=>{
      const p=preview.player
      for(const point of path)for(let i=0;i<1200;i++) {
        const dx=point.x-p.x,dz=point.z-p.z,d=Math.hypot(dx,dz)
        if(d<.04)break
        p.yaw=Math.atan2(-dx,-dz)
        preview.walk(p,0,1,Math.min(.04,d),false,1/60)
        if(i===1199)throw new Error('营业区路线受阻 '+JSON.stringify({point,player:{x:p.x,y:p.y,z:p.z}}))
      }
      return [p.x,p.y,p.z]
    },shop.path)
    const room=floor.rooms.find(room=>room.id===shop.room)
    assert(room,building+' 营业区不存在')
    await aim(pose,[(room.bounds.x0+room.bounds.x1)/2,floor.base+1.3,(room.bounds.z0+room.bounds.z1)/2])
    const sales=await capture(building+'-营业区')
    evidence.push({building,entry:entry.source,shop:shop.room,pane:pane.id,strikes,behind:broken.hit??null,
      images:[entrance,intact,after,interior,sales]})
    check()
  }

  // 门板与门洞分别验收：门洞能走，侧开的实体门扇必须挡人、能命中并能拆。
  const door=await page.evaluate(()=>{
    for(const part of preview.blueprint.parts.filter(p=>p.id.startsWith('front/b127667-v1/')&&p.role==='door'&&p.doorway)) {
      const axis=part.width<part.depth?'x':'z'
      const along=axis==='x'?'z':'x',length=axis==='x'?part.depth:part.width
      for(const offset of [0,-.3,.3])for(const span of [.45,.6,.9,1.2])for(const sign of [-1,1]) {
        const at={x:part.x,z:part.z}
        at[along]+=offset*length
        const x=at.x+(axis==='x'?sign*span:0),z=at.z+(axis==='z'?sign*span:0)
        const y=preview.ground(x,z)
        if(!preview.walk.safe({x,y,z}))continue
        if(preview.aim([x,y+1.64,z],[at.x,y+1.64,at.z],0)?.id===part.id)
          return {id:part.id,axis,sign,position:part[axis],extent:axis==='x'?part.width:part.depth,
            from:[x,y,z],at:[at.x,y+1.64,at.z]}
      }
    }
  })
  assert(door,'没有可实际碰撞的侧开门扇')
  await aim(door.from,door.at)
  const blocked=await page.evaluate(({axis,position,sign})=>{
    const p=preview.player
    for(let i=0;i<40;i++)preview.walk(p,0,1,.04,false,1/60)
    return {distance:(p[axis]-position)*sign,x:p.x,y:p.y,z:p.z}
  },door)
  // 行走以每步 4 cm 前进，最后一次碰撞前的位置应落在门板外一脚印至一步内。
  assert(blocked.distance>=door.extent/2+.3-1e-6&&blocked.distance<door.extent/2+.341,
    '门扇碰撞面与实际门板不符 '+JSON.stringify(blocked))
  assert.equal((await aim(door.from,door.at))?.id,door.id)
  await fire()
  assert(await page.evaluate(id=>preview.cuts.has(id)||preview.missing.has(id),door.id),'侧开门扇没有留下实际损坏')
  await page.evaluate(()=>preview.rebuild())
  assert.equal((await aim(door.from,door.at))?.id,door.id,'重建未恢复门扇')
  assert(await page.evaluate(()=>preview.cuts.size===0&&preview.missing.size===0),'重建后仍有旧破坏')
  evidence.push({door:door.id,blocked,rebuild:true})
  check()
  await writeFile(folder+'/'+name+'.json',JSON.stringify(evidence,null,2)+'\n','utf8')
  console.log(name,'店面可见内景、玻璃实击、入店、门扇碰撞和重建通过',folder)
} finally {await browser.close()}
