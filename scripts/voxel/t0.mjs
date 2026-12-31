import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'
import {PNG} from 'pngjs'

const file=pathToFileURL('纽约街角-预览.html').href
const out='checks/t0'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({channel:'chrome'})
const reports=[]

function pins(buffer) {
  const {data,width,height}=PNG.sync.read(buffer)
  const orange=[0,0]
  for(let y=Math.floor(height*.46);y<height*.54;y++) for(let x=0;x<width;x++) {
    const i=4*(y*width+x)
    if(data[i]>175 && data[i+1]>40 && data[i+1]<155 && data[i+2]<72) orange[Number(x>width/2)]++
  }
  return orange
}

async function live(webgl,touch) {
  const backend=webgl?'webgl2':'webgpu'
  const viewport=touch?{width:390,height:844}:{width:1280,height:720}
  const label=backend+'-'+viewport.width
  const page=await browser.newPage({viewport,offline:true,hasTouch:touch})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  const click=selector=>touch?page.tap(selector):page.click(selector)
  const capture=name=>page.screenshot({path:out+'/'+label+'-'+name+'.png'})
  async function ready(rule) {
    const layout=rule?'t0':'orchard-1'
    await page.waitForFunction(({layout,rule})=>{
      const data=document.querySelector('canvas')?.dataset
      return data?.ready==='true' && data.layout===layout && data.rule===rule && window.preview?.tick>4
    },{layout,rule},{timeout:90000})
    const data=await page.locator('canvas').evaluate(c=>c.dataset)
    assert.equal(data.physics,'worker')
    assert.equal(data.backend,backend)
    assert.equal(page.workers().length,1)
    if (rule) {
      assert.deepEqual(await page.evaluate(()=>preview.cutLog),[])
      assert.equal(await page.locator('#lab-'+rule).getAttribute('aria-pressed'),'true')
    }
  }
  async function pause() {
    await click('#pause')
    await page.waitForFunction(()=>preview.thread.paused)
  }
  const pointer=touch?await page.context().newCDPSession(page):undefined
  async function aimAndHit(side,n) {
    const yaw=await page.evaluate(()=>preview.player.yaw)
    const target=Math.atan2(side==='left' ? .9 : -.9,2.77)
    const dx=Math.round((yaw-target)/(touch ? .005 : .0022))
    if(pointer) {
      for(const [type,touchPoints] of [['touchStart',[{x:180,y:400}]],['touchMove',[{x:180+dx,y:400}]],['touchEnd',[]]]) {
        await pointer.send('Input.dispatchTouchEvent',{type,touchPoints})
      }
    } else {
      await page.mouse.move(640,360)
      await page.mouse.down({button:'middle'})
      await page.mouse.move(640+dx,360)
      await page.mouse.up({button:'middle'})
    }
    await page.waitForFunction(side=>preview.target()?.id.endsWith('/'+side+'/pin'),side,{timeout:5000})
    if(touch) await page.tap('#fine')
    else await page.mouse.click(640,360,{button:'right'})
    await page.waitForFunction(n=>preview.cutLog.length>=n,n,{timeout:5000})
    await page.waitForFunction(n=>preview.tick>preview.cutLog[n-1].tick+30,n)
    return page.evaluate(n=>preview.cutLog[n-1],n)
  }
  await page.goto(file+'#check'+(webgl?'&webgl':''))
  await ready()
  await pause()
  await click('#lab-enter')
  await ready('teardown')
  const orange=pins(await capture('start'))
  assert(orange.every(n=>n>100),label+' 未看到两侧木销 '+orange)
  const first=await aimAndHit('left',1)
  assert.equal(first.removed,1)
  assert.deepEqual(first.after,{voxels:2590,fixed:2590,bodies:1,components:1})
  assert.deepEqual(first.detached,[])
  const second=await aimAndHit('right',2)
  assert.deepEqual(second.before,first.after)
  assert.deepEqual(second.after,{voxels:2589,fixed:1522,bodies:2,components:2})
  assert.deepEqual(second.detached,[{serial:0,voxels:1067}])
  assert.equal(await page.evaluate(()=>preview.debris.size),1)
  await capture('drop')
  await pause()
  await click('#lab-log summary')
  await page.waitForSelector('#lab-log tbody tr')
  const rows=await page.locator('#lab-log tbody tr').allTextContents()
  assert.equal(rows.length,2)
  assert(rows[0].includes('2590→2589'))
  await capture('log')
  await click('#resume')
  await page.waitForFunction(()=>!preview.thread.paused)
  assert.equal(await page.evaluate(()=>preview.cutLog.length),2)
  await pause()
  await click('#lab-reset')
  await page.waitForFunction(()=>!preview.thread.paused && preview.tick>5 && !preview.cutLog.length)
  assert.equal(await page.evaluate(()=>preview.debris.size+preview.cuts.size+preview.missing.size),0)
  assert.deepEqual(pins(await capture('reset')),orange)
  await pause()
  await click('#lab-legacy')
  await ready('legacy')
  const old=await aimAndHit('left',1)
  assert.deepEqual(old.edits,first.edits)
  assert.equal(old.detached.length,15)
  assert.equal(old.after.voxels,2590)
  assert.equal(old.after.bodies,16)
  await capture('legacy')
  await pause()
  await click('#lab-teardown')
  await ready('teardown')
  assert.equal(await page.evaluate(()=>preview.debris.size),0)
  await pause()
  await click('#lab-leave')
  await ready()
  assert(await page.evaluate(()=>!preview.cutLog && !location.hash.includes('t0') && !location.hash.includes('rule=')))
  assert.deepEqual(errors,[])
  reports.push({label,orange,first,second,old})
  console.log(label,'实击、重建、规则切换与退出通过',orange)
  await page.close()
}

async function manual() {
  const page=await browser.newPage({offline:true})
  await page.goto(file+'#check&steps&t0')
  await page.waitForSelector('canvas[data-ready=true][data-physics=main]')
  const result=await page.evaluate(()=>{
    const p=window.preview
    const hit=(x,y)=>p.voxelCheck.strike([x,y,2.7],[x,y,0])
    if(!hit(-.9,1.64) || !hit(.9,1.64)) throw Error('双柱精凿未命中')
    const [piece]=p.debris
    const start=piece.worldCenter.y
    const speed=piece.velocity.length()+piece.spin.length()
    p.advance(6)
    const drop=start-piece.worldCenter.y
    if(!hit(0,3.15-drop)) throw Error('下落中未能复击顶板')
    p.advance(1)
    return {speed,drop,records:p.cutLog,loads:p.buildingLoads.size,retained:p.supports.retained.size}
  })
  assert.equal(result.speed+result.loads+result.retained,0)
  assert(result.drop>.02 && result.drop<.1)
  assert.equal(result.records.length,3)
  assert.equal(result.records[2].source,0)
  assert.equal(result.records[2].after.voxels,2588)
  assert.equal(result.records[2].shape.after.voxels,1066)
  assert.deepEqual(result.records[2].detached,[])
  await page.click('#pause')
  await page.click('#lab-log summary')
  const last=page.locator('#lab-log tbody tr:first-child td:nth-child(2)')
  assert.equal(await last.innerText(),'2589→2588')
  await page.check('#lab-log input')
  assert.equal(await last.innerText(),'1067→1066')
  for(const [width,height] of [[320,568],[568,320],[844,390]]) {
    await page.setViewportSize({width,height})
    for(const selector of ['#lab-legacy','#lab-log input','#lab-leave']) {
      await page.locator(selector).click({trial:true})
    }
    const overflow=await page.evaluate(()=>[...document.querySelectorAll('dialog, dialog button, #lab-log div')]
      .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.id || e.tagName))
    assert.deepEqual(overflow,[],width+' 像素菜单横向溢出')
    assert(await page.locator('dialog').evaluate(d=>d.scrollHeight<=d.clientHeight+1),width+' 像素菜单需要整页滚动')
    await page.screenshot({path:out+'/menu-'+width+'.png'})
  }
  await page.uncheck('#lab-log input')
  assert.equal(await last.innerText(),'2589→2588')
  reports.push({label:'同步步进',...result})
  console.log('同步步进初速、下落距离和复击剩余格数',result.speed,result.drop,result.records[2].after.voxels)
  await page.close()
}

async function ordinary() {
  const page=await browser.newPage({offline:true,viewport:{width:1280,height:720}})
  await page.goto(file+'#sample&low&t0')
  await page.waitForSelector('canvas[data-ready=true][data-layout=t0][data-rule=teardown][data-physics=worker]')
  assert.equal(await page.evaluate(()=>window.preview),undefined)
  await page.mouse.move(640,360)
  await page.mouse.down({button:'middle'})
  await page.mouse.move(497,360)
  await page.mouse.up({button:'middle'})
  await page.keyboard.press('KeyF')
  await page.waitForFunction(()=>document.querySelector('#lab-stats').textContent.includes('第 1 次'))
  await page.keyboard.press('KeyR')
  await page.waitForFunction(()=>document.querySelector('#lab-stats').textContent.includes('初始'))
  await page.keyboard.press('KeyP')
  await page.click('#lab-leave')
  await page.waitForSelector('canvas[data-ready=true][data-layout^=orchard20][data-quality=low]')
  assert.equal(await page.locator('#lab-stats').count(),0)
  await page.click('#pause')
  await page.click('#lab-enter')
  await page.waitForSelector('canvas[data-ready=true][data-layout=t0][data-quality=low]')
  await page.click('#pause')
  await page.click('#lab-leave')
  await page.waitForSelector('canvas[data-ready=true][data-layout^=orchard20][data-quality=low]')
  console.log('无检查标志的正式入口、普通锤击、重建及实楼低画质往返通过')
  await page.close()
}

try {
  for(const webgl of [false,true]) for(const touch of [false,true]) await live(webgl,touch)
  await manual()
  await ordinary()
  await writeFile(out+'/results.json',JSON.stringify(reports,null,2)+'\n')
} finally {
  await browser.close()
}
