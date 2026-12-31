import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'
import {PNG} from 'pngjs'

const file=pathToFileURL('纽约街角-预览.html').href
const out='checks/t1'
await mkdir(out,{recursive:true})
const trials=[
  {key:'wall',material:'concrete',start:[130,16,21],next:[129,16,21],axis:'x',label:'混凝土'},
  {key:'slab',material:'concrete',start:[31,37,3],next:[31,36,3],axis:'y',label:'混凝土'},
  {key:'room',material:'wood',start:[-124,18,-31],next:[-124,18,-32],axis:'z',label:'木材'},
]
const id=xyz=>'b15298-v1@'+xyz.join(',')
const reports=[]

// 只量准星周围的画布。等碎屑全部消失，比较一格切口及没有敲击的外围。
function compare(before,after) {
  const {data,width,height}=before
  const colors=new Set()
  let center=0,outside=0,patches=0
  const changed=new Set()
  for(let y=0;y<height;y+=7) for(let x=0;x<width;x+=7) {
    colors.add(data.readUInt32LE((y*width+x)*4))
  }
  assert(colors.size>100,'画面缺少有效场景')
  for(let y=-80;y<80;y++) for(let x=-80;x<80;x++) {
    const k=((height/2+y)*width+width/2+x)*4
    if(![0,1,2].some(i=>Math.abs(data[k+i]-after.data[k+i])>10)) continue
    const r=Math.max(Math.abs(x),Math.abs(y))
    if(r<30) center++
    else if(r>45) {
      // 分盒后的纹理插值在格线上可能产生孤立差点，另查有面积的 2×2 变化。
      outside++
      changed.add(k)
      if(changed.has(k-4)&&changed.has(k-width*4)&&changed.has(k-width*4-4)) patches++
    }
  }
  return {center,outside,patches}
}

async function live(browser,webgl,touch) {
  const backend=webgl?'webgl2':'webgpu'
  const viewport=touch?{width:390,height:844}:{width:1280,height:720}
  const label=backend+'-'+viewport.width
  const page=await browser.newPage({viewport,offline:true,hasTouch:touch})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  const click=selector=>touch?page.tap(selector):page.click(selector)
  const shot=async name=>PNG.sync.read(await page.screenshot({path:out+'/'+label+'-'+name+'.png'}))
  async function ready(layout) {
    await page.waitForFunction(layout=>document.querySelector('canvas')?.dataset.layout===layout &&
      document.querySelector('canvas')?.dataset.ready==='true' && window.preview?.tick>4,layout,{timeout:90000})
    const data=await page.locator('canvas').evaluate(el=>el.dataset)
    assert.equal(data.backend,backend)
    assert.equal(data.physics,'worker')
    assert.equal(page.workers().length,1)
  }
  async function pause() {
    await click('#pause')
    await page.waitForFunction(()=>preview.thread.paused)
  }
  async function settle() {
    const tick=await page.evaluate(()=>preview.tick)
    await page.waitForFunction(tick=>!preview.thread.paused && preview.tick>=tick+75,tick)
  }
  async function position(trial) {
    if(trial.key!=='wall') {
      await pause()
      await click('#lab-'+trial.key)
      await settle()
    }
    const target=await page.evaluate(()=>preview.target())
    assert.equal(target?.cell.id,id(trial.start))
    assert.equal(target.cell.material,trial.material)
    const hud=await page.locator('#lab-stats footer').innerText()
    assert(hud.includes(trial.label) && hud.includes(trial.start.join(', ')))
    return target
  }
  await page.goto(file+'#check'+(webgl?'&webgl':''))
  await ready('orchard-1')
  await pause()
  await shot('enter')
  await click('#lab-six')
  await ready('t1')
  assert.equal(await page.locator('canvas').getAttribute('data-rule'),'teardown')
  const result=[]
  for(const [index,trial] of trials.entries()) {
    const {key}=trial
    const first=await position(trial)
    const before=await shot(key)
    if(touch) await click('#fine')
    else await page.mouse.click(viewport.width/2,viewport.height/2,{button:'right'})
    await page.waitForFunction(n=>preview.cutLog.length===n,index+1,{timeout:12000})
    await page.waitForFunction(()=>preview.tick>preview.lastStrike.tick+100 && preview.stats().activeVoxels===0,null,{timeout:30000})
    const {hit,next,log,remaining}=await page.evaluate(()=>({
      hit:preview.lastStrike,next:preview.target(),log:preview.cutLog.at(-1),
      remaining:preview.surfaces.filter(b=>b.id===preview.lastStrike.id),
    }))
    assert.equal(hit.id,first.id)
    assert.deepEqual(hit.cell,first.cell)
    assert.equal(log.removed,1)
    assert.equal(log.before.voxels,845423-index)
    assert.equal(log.after.voxels,845422-index)
    assert.equal(log.edits.length,1)
    assert.equal(log.edits[0].id,first.id)
    assert.equal(next?.cell.id,id(trial.next))
    assert.equal(next.cell.material,'concrete')
    assert(Math.abs(Math.abs(next.point[trial.axis]-first.point[trial.axis])-.1)<1e-6)
    assert(!remaining.some(b=>['x','y','z'].every((a,i)=>
      Math.abs(b[a]-(trial.start[i]+.5)*.1)<b[['width','height','depth'][i]]/2)))
    const change=compare(before,await shot(key+'-cut'))
    console.log(label,key,first.cell.id,'→',next.cell.id,change)
    assert(change.center>60 && change.outside<40 && !change.patches,'切口像素与准星不符')
    result.push({trial,first,before,hit,next,log,change})
  }
  await pause()
  await click('#lab-log summary')
  await page.waitForSelector('#lab-log tbody tr')
  assert.equal(await page.locator('#lab-log tbody tr').count(),3)
  await shot('log')
  await click('#lab-reset')
  await page.waitForFunction(()=>!preview.thread.paused && preview.tick>4 && !preview.cutLog.length)
  assert.equal(await page.evaluate(()=>preview.remnants.size+preview.missing.size+preview.cuts.size+preview.debris.size),0)
  for(const item of result) {
    const target=await position(item.trial)
    assert.deepEqual(target.cell,item.first.cell)
    assert.equal(target.id,item.first.id)
    const rebuilt=compare(item.before,await shot(item.trial.key+'-rebuilt'))
    assert.deepEqual(rebuilt,{center:0,outside:0,patches:0})
    delete item.before
  }
  await pause()
  await click('#lab-leave')
  await ready('orchard-1')
  assert.equal(await page.locator('#lab-stats').count(),0)
  assert.deepEqual(errors,[])
  reports.push({label,result})
  await page.close()
}

async function ordinary(browser) {
  const page=await browser.newPage({offline:true})
  const ready=layout=>page.waitForSelector('canvas[data-ready=true][data-physics=worker][data-layout="'+layout+'"]')
  const sizes=async (selectors,name)=>{
    for(const [width,height] of [[320,568],[568,320],[844,390]]) {
      await page.setViewportSize({width,height})
      for(const selector of selectors) await page.locator(selector).click({trial:true})
      const overflow=await page.evaluate(()=>[...document.querySelectorAll('dialog,dialog button,#lab-log div')]
        .filter(e=>e.scrollWidth>e.clientWidth+1 || (e.tagName==='DIALOG' && e.scrollHeight>e.clientHeight+1))
        .map(e=>e.id||e.tagName))
      assert.deepEqual(overflow,[],width+' 像素视口菜单溢出')
      await page.screenshot({path:out+'/'+name+'-'+width+'.png'})
    }
  }
  await page.goto(file+'#low&webgl')
  await ready('orchard-1')
  await page.click('#pause')
  await sizes(['#lab-enter','#lab-six'],'enter')
  await page.click('#lab-six')
  await ready('t1')
  assert.equal(await page.evaluate(()=>window.preview),undefined)
  await page.keyboard.press('KeyF')
  await page.waitForFunction(()=>document.querySelector('#lab-stats span').textContent==='第 1 次')
  await page.click('#pause')
  await page.click('#lab-log summary')
  await page.waitForSelector('#lab-log tbody tr')
  await sizes(['#lab-slab','#lab-room','#lab-log input','#lab-leave'],'six')
  await page.click('#lab-reset')
  await page.waitForFunction(()=>document.querySelector('#lab-log').hidden)
  await page.keyboard.press('KeyP')
  await page.click('#lab-leave')
  await ready('orchard-1')
  assert.equal(await page.locator('canvas').getAttribute('data-quality'),'low')
  assert.equal(await page.locator('#lab-stats').count(),0)
  await page.close()
  console.log('普通锤击、三种小窗口菜单、重建和低画质往返通过')
}

const browser=await chromium.launch({channel:'chrome'})
try {
  for(const webgl of [false,true]) for(const touch of [false,true]) await live(browser,webgl,touch)
  await ordinary(browser)
  await writeFile(out+'/results.json',JSON.stringify(reports,null,2)+'\n')
} finally {
  await browser.close()
}
