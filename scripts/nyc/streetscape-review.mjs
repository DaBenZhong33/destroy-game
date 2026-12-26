import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {PNG} from 'pngjs'
import {sampleScene,customScene} from '../../src/game/city/types.ts'
import {fixedStreetPreview} from '../fixed-street-preview.mjs'
import {launch} from './browser.mjs'

const folder='checks/streetscape', preview='纽约街角-预览.html'
const versions={
  fixed:{title:'固定摆位 · 8d0f4dd',layout:'orchard20-2',file:await fixedStreetPreview()},
  sample:{title:'B 级老式商业街',layout:sampleScene,file:preview},
  custom:{title:'定制演示',layout:customScene,file:preview},
}
const sizes=[[1280,720],[390,844]]
const report={versions,comparisons:[]}

// 机位与准星方向对两版共用。路面和人行道分别拍摄，定制点另与 B 级同位置比较。
function view(key,title,x,z,tx,tz,pitch,target) {
  return {key,title,pose:{x,z,yaw:Math.atan2(x-tx,z-tz),pitch},target}
}
const views=[
  view('o-minus','Orchard Street · o−',0,-8.9,0,-24,.11),
  view('o-minus-near','o− · 路边垃圾桶与停车',-5.68,-11.1,-4.2,-14.9,-.13),
  view('o-plus','Orchard Street · o+',0,8.9,0,24,.11),
  view('o-plus-near','o+ · 树池旁的消防栓',6.1,16.55,5.1,19.8,-.21),
  view('r-minus','Rivington Street · r−',-8.9,.48,-24,.48,.11),
  view('r-minus-near','r− · 商铺前的步行带',-11.4,6.1,-15.1,5.02,-.18),
  view('r-plus','Rivington Street · r+',8.9,.48,24,.48,.11),
  view('r-plus-near','r+ · 消防栓与路缘',11.5,-4.9,14.57,-3.6,-.2),
  view('lamp','Orchard Street · o− · S 级指定红灯杆',.7,-24.1,-4.2,-20.5,.26,'prop/pole:o-:pin:heritage/'),
  view('mail','Rivington Street · r− · A 级替换蓝邮箱',-11.8,-1.5,-14.24,-3.61,-.24,'prop/mailbox:r-:'),
]

async function capture(page,version,width,height) {
  const {file,layout}=versions[version], url=pathToFileURL(file)
  url.hash='check&sample'+(version==='custom'?'&custom':'')
  await page.goto(url.href)
  const canvas=page.locator('canvas[data-ready]')
  await canvas.waitFor({timeout:60000})
  const info=await canvas.evaluate(el=>({...el.dataset}))
  assert.equal(info.ready,'true')
  assert.equal(info.layout,layout)
  assert.equal(info.backend,'webgpu')
  assert.equal(info.fallback,'false')
  assert.equal(info.quality,'normal')
  await page.addStyleTag({content:'body > :not(canvas) { visibility:hidden !important }'})
  const images={}
  for(const {key,pose,target} of views) {
    if((version==='fixed' && target) || (version==='custom' && !target))continue
    const actual=await page.evaluate(async pose=>{
      const g=window.preview
      Object.assign(g.player,pose,{y:g.ground(pose.x,pose.z),grounded:true,vy:0})
      const tick=g.tick
      while(g.tick-tick<60)await new Promise(requestAnimationFrame)
      return {player:{...g.player},stable:g.stats().stable,cuts:g.cuts.size,hit:g.target(1)?.id}
    },pose)
    const name=width+'-'+key+'-'+version+'.png'
    assert(actual.stable && actual.player.grounded && !actual.cuts,name+' 落脚点无效')
    for(const [k,v] of Object.entries(pose))assert(Math.abs(actual.player[k]-v)<1e-6,name+' 机位偏移 '+k)
    if(version==='custom')assert(actual.hit?.startsWith(target),name+' 定制件未对准：'+actual.hit)
    const png=await canvas.screenshot({path:folder+'/'+name})
    const image=PNG.sync.read(png)
    assert.equal(image.width,width)
    assert.equal(image.height,height)
    assert(new Set(image.data).size>180,name+' 画布颜色不足')
    images[key]={name,y:actual.player.y,hit:actual.hit}
  }
  return images
}

async function compare(size,shots) {
  for(const {key,title,pose,target} of views) {
    const pair=target?['sample','custom']:['fixed','sample']
    const [before,after]=pair.map(id=>shots[id][key])
    assert.equal(before.y,after.y,key+' 两版高度不同')
    const [a,b]=await Promise.all([before,after].map(async shot=>PNG.sync.read(await readFile(folder+'/'+shot.name))))
    let changed=0,center=0
    for(let i=0;i<a.data.length;i+=4) {
      if(Math.max(...[0,1,2].map(c=>Math.abs(a.data[i+c]-b.data[i+c])))<=24)continue
      changed++
      if(Math.abs(i/4%a.width-a.width/2)<a.width*.12 &&
        Math.abs(Math.floor(i/4/a.width)-a.height/2)<a.height*.2)center++
    }
    assert(changed>300 && (!target || center>100),after.name+' 同机位未见预期变化')
    report.comparisons.push({key,title,size,pair,pose:{...pose,y:before.y},before,after,changed,center})
  }
}

function review() {
  function row({title,pair,before,after}) {
    return '<section><h3>'+title+'</h3><div>'+[before,after].map(({name},i)=>{
      const {title:label,layout}=versions[pair[i]]
      return `<figure><figcaption>${label} <small>${layout}</small></figcaption>
        <a href="${name}"><img src="${name}" alt="${title} · ${label}"></a></figure>`
    }).join('')+'</div></section>'
  }
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>NYC-021 街景对照</title>
<style>
body{font:16px/1.6 "Segoe UI","Microsoft YaHei",sans-serif;color:#ecf4ef;background:#121817;margin:0 auto;padding:16px;max-width:1560px}
h1{font-size:26px}h2{border-top:1px solid #527369;padding-top:16px;color:#9fe6d2}
h3{font-size:17px;margin:24px 0 0}a{color:#9fe6d2;margin-right:14px}small{color:#abc0b9}
div{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
figure{margin:0}figcaption{margin:6px 0}figure a,img{display:block;margin:0;width:100%}strong{color:#ffd88e}
article{margin:0 auto;max-width:812px}@media(max-width:680px){div{grid-template-columns:1fr}}
</style><body>
<h1>NYC-021 · 街景同机位对照</h1>
<p><strong>视觉效果与后续范围待用户确认。</strong> 仅限原 20 栋。A、S 级为定制演示，不代表实测。硬件 WebGPU · 普通画质。</p>
<nav><a href="#desktop">桌面</a><a href="#portrait">竖屏</a><a href="#demo">定制</a>
<a href="../../${preview}#sample">试玩 B 级</a><a href="../../${preview}#sample&amp;custom">试玩定制</a><a href="report.json">机位及像素记录</a></nav>
${sizes.map(([width,height])=>{
    const mobile=width<height
    const rows=report.comparisons.filter(r=>r.size[0]===width)
    return (mobile?'<article>':'')+`<h2 id="${mobile?'portrait':'desktop'}">${mobile?'模拟竖屏':'桌面'} · ${width} × ${height}</h2>
      ${rows.filter(r=>r.pair[0]==='fixed').map(row).join('')}
      <h2 id="${mobile?'demo-mobile':'demo'}">定制点与 B 级对照</h2>
      ${rows.filter(r=>r.pair[1]==='custom').map(row).join('')}`+(mobile?'</article>':'')
  }).join('')}</body></html>`
}

await mkdir(folder,{recursive:true})
const browser=await launch()
try {
  report.browser=browser.version()
  for(const v of Object.values(versions))v.sha256=createHash('sha256').update(await readFile(v.file)).digest('hex')
  for(const size of sizes) {
    const [width,height]=size,shots={}
    for(const version of Object.keys(versions)) {
      const page=await browser.newPage({offline:true,viewport:{width,height},hasTouch:width<height})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
      page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
      try {
        shots[version]=await capture(page,version,width,height)
        assert.deepEqual(errors,[])
      } finally {await page.close()}
    }
    await compare(size,shots)
  }
  await writeFile(folder+'/report.json',JSON.stringify(report,null,2)+'\n')
  await writeFile(folder+'/index.html',review())
  const page=await browser.newPage({offline:true})
  await page.goto(pathToFileURL(folder+'/index.html').href)
  assert.equal(await page.locator('img').count(),report.comparisons.length*2)
  await page.evaluate(()=>Promise.all(Array.from(document.images,img=>img.decode())))
  for(const [width,height] of sizes) {
    await page.setViewportSize({width,height})
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'对照页横向溢出')
  }
  console.log('同机位对照',report.comparisons.length,'组，视觉效果待用户确认：',folder+'/index.html')
} finally {await browser.close()}
