import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {PNG} from 'pngjs'
import {viewport} from '../../src/game/core/viewport.ts'
import {launch,streetPage} from './browser.mjs'
import {comparison} from './comparison.mjs'
import {write} from './io.mjs'
import {poses} from './match.mjs'
import {photos} from './photos.mjs'
import {city} from './sites.mjs'

const width=1920,height=1080,rad=Math.PI/180
const folder='checks/nyc/views'
const buildings=comparison(), faces=buildings.flatMap(b=>b.faces)
const preview=await readFile('纽约街角-预览.html')
const sha256=data=>createHash('sha256').update(data).digest('hex')

async function verifyScene(page) {
  const actual=await page.evaluate(()=>{
    const {city,parts}=window.preview.blueprint
    const walls={},doors={}
    for (const p of parts) {
      const face=p.id.slice(0,p.id.lastIndexOf('/'))
      if (!face.startsWith('front/b')) continue
      if (p.material==='brick' || p.material==='concrete') (walls[face]??=[]).push(p.color)
      if (p.material==='wood' && Math.abs(p.height-2.39)<1e-6) doors[face]=(doors[face]??0)+1
    }
    return {buildings:city.buildings.filter(b=>b.id.startsWith('b')),walls,doors}
  })
  assert.equal(actual.buildings.length,buildings.length)
  for(const {id,key,faces} of buildings) {
    assert.deepEqual(actual.buildings.find(b=>b.id===id),{...city.buildings.find(b=>b.id===key),id})
    for(const {side,base,doors} of faces) {
      const prefix='front/'+id+'/'+side
      assert.deepEqual([...new Set(actual.walls[prefix])],[parseInt(base.slice(1),16)],prefix)
      assert.equal(actual.doors[prefix],doors,prefix)
    }
  }
}

// 从游戏实际视场截取照片对应的中心区域，不缩放原照片。校正机位仅供目视定位。
function photoView(tag) {
  const [x,z,heading,pitch,hfov]=poses[tag], [w,h]=photos[tag].size
  const {fov}=viewport(width,height,1)
  const pixels=height*Math.tan(hfov*rad/2)/Math.tan(fov*rad/2)
  const cw=Math.round(pixels), ch=Math.round(pixels*h/w)
  assert(cw<=width && ch<=height,tag+' 的视场超过游戏画面')
  return {name:tag,x,z,yaw:-heading*rad,pitch:pitch*rad,
    clip:{x:Math.floor((width-cw)/2),y:Math.floor((height-ch)/2),width:cw,height:ch}}
}

function frontView({face,center:[a,c],normal:[nx,nz]},distance) {
  return {name:face.replace('/','-'),x:a+nx*distance,z:c+nz*distance,yaw:Math.atan2(nx,nz),pitch:25.4*rad}
}

// 总览只排游戏正面照，按冻结名单顺序。不内嵌历史照片或其改编图。
async function contactSheet(page,views) {
  const cards=views.map(({name},i)=>{
    const f=faces[i],street=f.side==='o'?'Orchard':'Rivington'
    return '<section><b>'+f.face+'　'+street+'</b><span>'+f.base+(f.color?'':' 模板')+
      '</span><img src="'+name+'.png" alt="'+f.face+'"></section>'
  })
  write(folder+'/index.html',`<!doctype html><meta charset="utf-8"><title>实楼 24 面 · 游戏正面总览</title>
<style>
body{margin:0;background:#101618;color:#fff;display:grid;grid-template-columns:repeat(3,1fr);
font:16px/34px "Segoe UI","Microsoft YaHei",sans-serif}
section{padding:0 5px 6px}b{margin-left:8px}span{float:right;margin-right:8px;color:#89e6cf}img{display:block;width:100%}
</style>`+cards.join('\n'))
  await page.setViewportSize({width:1470,height:900})
  await page.goto(pathToFileURL(folder+'/index.html').href)
  await page.evaluate(()=>Promise.all(Array.from(document.images,img=>img.decode())))
  await page.screenshot({path:folder+'/fronts.jpg',fullPage:true,quality:86})
}

await mkdir(folder,{recursive:true})
const start=performance.now()
const browser=await launch()
try {
  const {page,check,state}=await streetPage(browser,{width,height})
  assert.equal(state.quality,'normal')
  await verifyScene(page)
  await page.waitForFunction(()=>preview.stats().stable)
  // 在同一组距离中统一选最远的安全落脚位置，不能只给个别面换机位。
  const distance=await page.evaluate(sets=>{
    const g=window.preview, initial={...g.player}
    const result=sets.find(([,views])=>views.every(({x,z})=>{
      Object.assign(g.player,{x,z,y:g.ground(x,z)})
      return g.stats().stable
    }))
    Object.assign(g.player,initial)
    return result?.[0]
  },[12.5,12,11.5,11,10.8,10,9.3].map(d=>[d,faces.map(f=>frontView(f,d))]))
  assert(distance,'未找到所有立面共用的安全拍摄距离')
  const views=faces.map(f=>frontView(f,distance))
  const tags=[...new Set(faces.map(f=>f.photo))].sort()
  const shots=[...views,...tags.map(photoView)]
  // 街面仰角无法同时看清高塔檐顶与入口，额外留一张上部图，不替换标准图。
  shots.push({...views.find(v=>v.name==='1158170-o'),name:'1158170-top',pitch:51*rad})
  await page.addStyleTag({content:'body > :not(canvas) { visibility:hidden !important }'})
  for(const shot of shots) {
    const {name,clip,...pose}=shot
    const actual=await page.evaluate(async pose=>{
      const g=window.preview
      Object.assign(g.player,pose,{y:g.ground(pose.x,pose.z),grounded:true,vy:0})
      const tick=g.tick
      while(g.tick-tick<32) await new Promise(requestAnimationFrame)
      return {...g.player,stable:g.stats().stable,cuts:g.cuts.size}
    },pose)
    assert.equal(actual.cuts,0)
    for(const [k,v] of Object.entries(pose)) assert(Math.abs(actual[k]-v)<1e-6,name+' 机位偏移 '+k)
    if(!clip)assert(actual.stable,name+' 落脚点无效')
    const png=await page.screenshot({path:folder+'/'+name+'.png',clip})
    const image=PNG.sync.read(png)
    assert.equal(image.width,clip?.width??width)
    assert.equal(image.height,clip?.height??height)
    assert(new Set(image.data).size>180,name+' 颜色不足')
    Object.assign(shot,{y:actual.y,sha256:sha256(png),bytes:png.length})
  }
  assert.equal(new Set(shots.map(s=>s.sha256)).size,shots.length,'重复画面')
  await contactSheet(page,views)
  check()
  const report={previewSha256:sha256(preview),browser:browser.version(),state,width,height,distance,
    seconds:(performance.now()-start)/1000,shots}
  write(folder+'/manifest.json',JSON.stringify(report,null,2))
  console.log(folder,faces.length,'面统一拍摄距离',distance,'米，照片机位',tags.join('、'),'及塔顶，共',shots.length,'张')
} finally {await browser.close()}
