import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {PNG} from 'pngjs'

const browser=await chromium.launch({channel:'chrome'})
const file=pathToFileURL('纽约街角-预览.html').href
const reports=[]
await mkdir('checks',{recursive:true})
try{
  for(const webgl of [false,true]){
    const backend=webgl?'webgl2':'webgpu'
    const page=await browser.newPage({viewport:{width:1280,height:720},offline:true})
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
    await page.addInitScript(()=>{
      const Original=window.Worker
      window.Worker=class extends Original{
        constructor(...args){
          super(...args)
          window.physics=this
          this.addEventListener('message',e=>{
            const m=e.data
            if(m.kind!=='frame')return
            if(window.captureNext && m.sign.detached){
              window.captureNext=false
              window.oldFrame=m
              e.stopImmediatePropagation()
            }
          })
        }
      }
      window.late=()=>physics.dispatchEvent(new MessageEvent('message',{data:window.oldFrame}))
    })
    async function ready(){
      await page.waitForSelector('canvas[data-ready=true]',{timeout:90000})
      await page.waitForFunction(()=>preview.tick>=5 && preview.thread && !preview.thread.paused)
      const canvas=page.locator('canvas')
      assert.equal(await canvas.getAttribute('data-physics'),'worker')
      assert.equal(await canvas.getAttribute('data-backend'),backend)
      assert.equal(page.workers().length,1)
    }
    const ticks=async n=>page.waitForFunction(end=>preview.tick>=end,await page.evaluate(()=>preview.tick)+n)
    const state=()=>page.evaluate(()=>({
      tick:preview.tick,sign:preview.sign,player:{...preview.player},bodies:preview.stats().bodies,
      chips:preview.stats().voxels,cuts:preview.cuts.size,missing:preview.missing.size,epoch:preview.thread.epoch,
    }))
    async function rejectOld(){
      const result=await page.evaluate(()=>{
        const before=preview.thread.rejected
        late()
        return preview.thread.rejected-before
      })
      assert.equal(result,1)
    }
    await page.goto(file+'#check&low'+(webgl?'&webgl':''))
    await ready()
    // 物理线程忙时仍能操作视角和换挡。只阻塞测试线程一次，结束后核对实际补步。
    const [worker]=page.workers()
    await page.mouse.move(640,360)
    await page.mouse.down({button:'middle'})
    const initial=await page.evaluate(async()=>{
      // 首显和阻塞期间的响应分开记录。输入从画面开始连续绘制后发出。
      const start=performance.now()
      let last=start,longest=0,steady=0
      while(steady<10){
        await new Promise(resolve=>requestAnimationFrame(resolve))
        const now=performance.now()
        longest=Math.max(longest,now-last)
        steady=now-last<50?steady+1:0
        last=now
        if(now-start>15000)throw Error('未连续绘制十帧')
      }
      const observe=()=>{
        const yaw=preview.viewAngles().yaw-preview.player.yaw
        if(document.querySelector('[data-tool="1"]').getAttribute('aria-pressed')==='true' && Math.abs(yaw+.132)<1e-6)
          window.feedback={t:performance.now(),yaw}
        else requestAnimationFrame(observe)
      }
      requestAnimationFrame(observe)
      return {tick:preview.tick,t:last,wait:last-start,longest}
    })
    const busy=worker.evaluate(()=>{
      const start=performance.now()
      while(performance.now()<start+400){}
      return {start:performance.timeOrigin+start,end:performance.timeOrigin+performance.now()}
    })
    await page.keyboard.press('Digit2')
    await page.mouse.move(700,360)
    await page.mouse.up({button:'middle'})
    await page.waitForFunction(()=>window.feedback?.t,null,{timeout:5000})
    const feedback=await page.evaluate(()=>window.feedback)
    const block=await busy
    const origin=await page.evaluate(()=>performance.timeOrigin)
    console.log(backend,'阻塞起止、反馈、转角',block.start-origin-initial.t,block.end-origin-initial.t,feedback.t-initial.t,feedback.yaw)
    assert(origin+feedback.t>=block.start && origin+feedback.t<block.end && Math.abs(feedback.yaw+.132)<1e-6,'物理阻塞期间主线程未响应')
    await page.waitForFunction(t=>preview.tick>=t+32,initial.tick)
    const caught=await page.evaluate(({tick,t})=>({steps:preview.tick-tick,ms:performance.now()-t}),initial)
    assert(Math.abs(caught.ms-caught.steps*1000/60)<100,'主动延迟后补步超时')
    // 在物理线程停顿的一个间隙中换挡并打开菜单，恢复后准星和真实工具必须一致。
    const held=worker.evaluate(()=>{
      const until=performance.now()+300
      while(performance.now()<until){}
    })
    await page.keyboard.press('Digit1')
    await page.waitForSelector('[data-tool="0"][aria-pressed=true]')
    await page.keyboard.press('KeyP')
    await held
    await page.waitForFunction(()=>preview.thread.paused)
    await page.keyboard.press('KeyP')
    await page.waitForFunction(()=>!preview.thread.paused)
    await ticks(4)
    assert.equal(await page.evaluate(()=>preview.thread.tool),0,'暂停边界换挡未同步')
    await page.evaluate(()=>Object.assign(preview.player,
      {x:-5.6,y:.15,z:6.77,yaw:Math.PI/2,pitch:Math.atan2(2.71,2.42)}))
    await ticks(5)
    await page.keyboard.press('Digit3')
    await page.keyboard.down('KeyF')
    await page.waitForFunction(()=>preview.sign.held)
    await page.evaluate(()=>{preview.player.yaw=0})
    await page.waitForFunction(()=>preview.sign.z<5.8)
    await page.evaluate(()=>{window.captureNext=true})
    await page.waitForFunction(()=>window.oldFrame)
    await page.keyboard.press('KeyP')
    await page.waitForFunction(()=>preview.thread.paused)
    await page.keyboard.up('KeyF')
    const stopped=await state()
    await rejectOld()
    await page.waitForTimeout(350)
    assert.deepEqual(await state(),stopped,'暂停时仍写入旧状态')
    await page.keyboard.press('KeyP')
    await page.waitForFunction(()=>!preview.thread.paused && !preview.sign.held)
    await ticks(4)
    const resumed=await state()
    assert(resumed.tick-stopped.tick<20 && resumed.sign.detached,'恢复误补暂停时间或丢件')
    await page.evaluate(()=>{window.oldFrame=undefined;window.captureNext=true})
    await page.waitForFunction(()=>window.oldFrame)
    await page.keyboard.press('KeyR')
    await rejectOld()
    await ticks(12)
    const reset=await state()
    assert(!reset.sign.detached && !reset.sign.held && !reset.chips && !reset.bodies && !reset.cuts && !reset.missing)
    await page.evaluate(()=>{for(let i=0;i<5;i++)preview.rebuild()})
    await ticks(6)
    await rejectOld()
    const clean=await state()
    assert(!clean.sign.detached && !clean.chips && !clean.bodies && !clean.cuts && !clean.missing)
    await page.evaluate(()=>Object.assign(preview.player,{x:-6.25,y:.15,z:8.6,yaw:Math.PI/2,pitch:0}))
    await ticks(4)
    await page.keyboard.press('KeyF')
    await page.waitForFunction(()=>preview.cuts.has('shell/east/pane/0') && preview.stats().voxels>0)
    let closed=false
    worker.once('close',()=>{closed=true})
    await page.keyboard.press('KeyP')
    await page.locator('#sample-toggle').click()
    await page.waitForFunction(()=>document.querySelector('canvas')?.dataset.layout?.startsWith('orchard20'),null,{timeout:90000})
    await ready()
    assert(closed,'原街角物理线程仍在运行')
    const sample=await state()
    assert(!sample.cuts && !sample.chips && !sample.missing && !sample.bodies)
    assert(!await page.evaluate(()=>window.oldFrame))
    const image=PNG.sync.read(await page.locator('canvas').screenshot({path:'checks/p3-'+backend+'.png'}))
    assert(new Set(image.data).size>180)
    const [newWorker]=page.workers()
    assert.notEqual(newWorker,worker)
    let sampleClosed=false
    newWorker.once('close',()=>{sampleClosed=true})
    await page.keyboard.press('KeyP')
    await page.locator('#sample-toggle').click()
    await page.waitForSelector('canvas[data-layout="orchard-1"][data-ready=true]',{timeout:90000})
    await ready()
    assert(sampleClosed,'实楼物理线程仍在运行')
    const returned=await state()
    assert(!returned.cuts&&!returned.missing&&!returned.chips&&!returned.bodies)
    assert.deepEqual(errors,[])
    const report={backend,settleMs:initial.wait,longestStartMs:initial.longest,feedbackMs:feedback.t-initial.t,caught,pauseTick:stopped.tick,
      resumedTick:resumed.tick,resetTick:reset.tick,epochs:clean.epoch,sampleTick:sample.tick,returnTick:returned.tick}
    reports.push(report)
    console.log(report)
    await page.close()
  }
  for (const blocked of [false,true]) {
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,offline:true})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    if (blocked) await page.addInitScript(()=>{
      window.Worker=class {constructor(){throw new DOMException('禁用线程回退测试','SecurityError')}}
    })
    await page.goto(file+'#webgl&low')
    await page.waitForSelector('canvas[data-ready=true]',{timeout:90000})
    const canvas=page.locator('canvas')
    assert(!await page.evaluate(()=>window.preview))
    assert.equal(await canvas.getAttribute('data-physics'),blocked?'main':'worker')
    const before=PNG.sync.read(await canvas.screenshot())
    await page.keyboard.down('ArrowLeft')
    await page.waitForTimeout(450)
    await page.keyboard.up('ArrowLeft')
    const after=PNG.sync.read(await canvas.screenshot())
    let pixels=0
    for(let i=0;i<before.data.length;i+=4)if(Math.abs(before.data[i]-after.data[i])>18)pixels++
    assert(pixels>before.width*before.height*.12,'普通试玩转向未改变画面')
    await page.tap('#pause')
    await page.locator('dialog[open]').waitFor()
    await page.tap('#resume')
    await page.locator('dialog[open]').waitFor({state:'hidden'})
    assert.deepEqual(errors,[])
    console.log('普通竖屏试玩',blocked?'主线程回退':'独立物理线程',pixels)
    reports.push({blocked,pixels})
    await page.close()
  }
  await writeFile('checks/p3-live.json',JSON.stringify(reports,null,2))
}finally{await browser.close()}
