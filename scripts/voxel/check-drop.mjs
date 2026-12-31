import {chromium} from 'playwright'
import {PNG} from 'pngjs'
import assert from 'node:assert/strict'
import {thresholds} from './materials.mjs'
import baseline from '../../docs/nyc/i15-contacts.json' with {type:'json'}
const sample=baseline.runs.find(r=>r.group==='full')
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try{
  for(const [width,height] of [[1200,800],[390,844]]){
    const page=await browser.newPage({viewport:{width,height}})
    await page.addInitScript(()=>{
      const gl=WebGL2RenderingContext.prototype
      window.triangles=0
      for(const name of ['drawArrays','drawElements','drawElementsInstanced']){
        const original=gl[name]
        gl[name]=function(...args){
          if(args[0]===this.TRIANGLES)
            window.triangles+=(name==='drawArrays'?args[2]:args[1])*(name==='drawElementsInstanced'?args[4]:1)/3
          return original.apply(this,args)
        }
      }
    })
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(new URL('../../checks/drop.html',import.meta.url).href)
    await page.waitForSelector('#stats small',{timeout:60000})
    const initial=await page.evaluate(()=>({ms:Math.round(performance.now()),triangles:window.triangles}))
    console.log(width,'首帧',initial)
    assert.ok(initial.triangles>0&&initial.triangles<2000000)
    const capture=async name=>{
      const {data}=PNG.sync.read(await page.screenshot({path:'checks/drop'+width+name+'.png'}))
      let dark=0
      for(let i=0;i<data.length;i+=4)if(data[i]<150)dark++
      assert.ok(dark>width*height*.06)
      return data
    }
    assert.match(await page.locator('#stats').textContent(),/10 厘米网格/)
    const before=await capture('start')
    // 不能只检测页面背景和面板，实例矩阵格式错误会让不透明外墙完全消失。
    let wall=0
    for(let i=0;i<before.length;i+=4)
      if(before[i]>before[i+2]+10&&before[i]<180)wall++
    assert.ok(wall>width*height*.025,'六层楼外墙未显示')
    await page.waitForTimeout(150)
    assert.equal(await page.evaluate(()=>window.triangles),initial.triangles)
    if(width===1200){
      for(const [w,h] of [[1200,800],[1280,720],[1024,680],[390,844],[360,740],[844,390]]){
        await page.setViewportSize({width:w,height:h})
        if(w<=860)await page.click('#settings')
        const fits=await page.evaluate(()=>{
          const bounds=s=>document.querySelector(s).getBoundingClientRect()
          const form=bounds('form'),params=bounds('#more'),run=bounds('#run')
          return bounds('header').bottom<=form.top&&form.bottom<=bounds('footer').top&&
            params.height>0&&params.bottom<=run.top&&run.bottom<=form.bottom&&
            form.left>=0&&form.right<=innerWidth&&document.elementFromPoint(run.x+5,run.y+5)?.id==='run'
        })
        assert(fits,w+'×'+h+' 参数或重新模拟按钮被遮挡')
        if(w<=860)await page.click('#settings')
      }
      await page.setViewportSize({width,height})
    }
    await page.click('#play')
    await page.waitForFunction(()=>Number(document.querySelector('#seek').value)>10)
    await page.locator('#seek').press('End')
    await page.waitForTimeout(400)
    const after=await capture('end')
    let changed=0
    for(let i=0;i<after.length;i+=4)if(Math.abs(before[i]-after[i])>20)changed++
    assert.ok(changed>width*height*.01)
    const stats=page.locator('#stats')
    console.log(width,changed,await stats.textContent())
    assert.ok((await stats.textContent()).endsWith(`· ${sample.count} 块 · ${sample.remaining} 格`))
    assert.match(await page.locator('header b + small').textContent(),/有配筋 · 最大块 91%/)
    assert.ok((await stats.textContent()).includes(`互撞复裂 ${sample.mutual} 次`))
    await page.selectOption('#scene','glass')
    await page.waitForSelector('header b:has-text("单窗")')
    await page.waitForSelector('#stats:has-text("192 格")')
    const intact=await capture('pane')
    await page.locator('#seek').press('End')
    await page.waitForFunction(()=>/玻璃破碎 [1-9]/.test(document.querySelector('header small').textContent))
    const broken=await capture('shards')
    let moved=0
    for(let i=0;i<broken.length;i+=4)if(Math.abs(intact[i]-broken[i])>20)moved++
    assert.ok(moved>width*height*.01)
    assert.match(await stats.textContent(),/\d{2} 块 · 192 格/)
    for(const [kind,title] of [['wood','木板'],['brick','砖墙'],['concrete','混凝土'],['rebarConcrete','钢筋混凝土']]){
      await page.selectOption('#scene',kind)
      await page.waitForSelector('header b:has-text("'+title+'")')
      await page.waitForSelector('#stats:has-text("1536 格")')
      const threshold=page.locator(kind==='rebarConcrete'?'#threshold':'#materialThreshold')
      if(kind!=='rebarConcrete')assert.equal(+await threshold.inputValue(),thresholds[kind])
      const initial=await capture(kind+'-initial')
      await page.locator('#seek').press('End')
      await page.waitForFunction(()=>/断裂 [1-9]|灰缝 [1-9]|钢筋暴露 [1-9]/.test(document.querySelector('header small').textContent))
      const final=await capture(kind+'-fallen')
      let diff=0
      for(let i=0;i<final.length;i+=4)if(Math.abs(initial[i]-final[i])>20)diff++
      assert.ok(diff>width*height*.01)
      console.log(width,kind,await stats.textContent())
      assert.match(await stats.textContent(),/· [2-9]\d* 块 · 1536 格/)
      if(kind==='rebarConcrete')assert.match(await page.locator('header b + small').textContent(),/钢筋暴露 [1-9]/)
      if(kind==='brick'){
        const counts=page.locator('header b + small')
        assert.match(await counts.textContent(),/砖体 0$/)
        if(width<860)await page.click('#settings')
        const strength=page.locator('#brickStrength')
        assert.equal(await strength.inputValue(),'2.5')
        await strength.press('Home')
        await page.click('#run')
        await page.waitForSelector('#run:enabled')
        await page.locator('#seek').press('End')
        await page.waitForFunction(()=>/砖体 [1-9]/.test(document.querySelector('header small').textContent))
        await capture('brick-fractured')
      }
      if(width<860)await page.click('#settings')
      await threshold.press('End')
      await page.click('#run')
      await page.waitForSelector('#run:enabled')
      await page.locator('#seek').press('End')
      await page.waitForFunction(()=>document.querySelector('#seek').value===document.querySelector('#seek').max)
      if(kind==='rebarConcrete'){
        if(width<860)await page.click('#settings')
        await threshold.fill('7')
      }
      assert.match(await stats.textContent(),/· 1 块 · 1536 格/)
    }
    const structure=await page.inputValue('#threshold')
    const rebar=await page.inputValue('#rebarThreshold')
    await page.selectOption('#scene','metal')
    await page.waitForSelector('header b:has-text("金属梁")')
    const status=page.locator('header b + small')
    const seek=page.locator('#seek')
    const checkStraight=async()=>{
      await status.filter({hasText:'未撞击'}).waitFor({timeout:3000})
      assert.equal(await stats.locator('small').textContent(),'1 块 · 768 格')
    }
    const checkDefaults=async()=>{
      assert.equal(await page.inputValue('#metalYield'),'9')
      assert.equal(await page.inputValue('#metalBreak'),'24')
      assert.equal(await page.inputValue('#height'),'10')
      assert.ok(await page.isChecked('#damage'))
    }
    const checkMetal=async(meters,state,count)=>{
      await page.selectOption('#height',String(meters))
      await page.click('#run')
      await page.waitForSelector('#run:enabled')
      await seek.press('End')
      await page.waitForFunction(expected=>{
        const slider=document.querySelector('#seek')
        const label=document.querySelector('header b + small')
        return slider.value===slider.max&&new RegExp(expected).test(label.textContent)
      },state.source,{timeout:3000})
      const info=await stats.textContent(),label=await status.textContent()
      console.log(width,'metal',info,label)
      assert.ok(info.startsWith(meters+' 米')&&info.includes('· '+count+' 块 · 768 格'),info)
      assert.match(label,state)
    }
    await checkStraight()
    await checkDefaults()
    await capture('metal-initial')
    await checkMetal(1,/未屈服/,1)
    await capture('metal-low')
    await checkMetal(10,/已屈服/,1)
    assert.match(await status.textContent(),/[1-9]\d*(?:\.\d+)?\s*°/)
    const bent=await capture('metal-bent')
    await checkMetal(50,/已断裂/,2)
    await capture('metal-broken')
    await seek.press('Home')
    await checkStraight()
    if(width<860)await page.click('#settings')
    await page.fill('#metalYield','18')
    await page.fill('#metalBreak','40')
    await checkMetal(10,/未屈服/,1)
    const straight=await capture('metal-straight')
    // 同一落差，排除标题、参数面板和回放条，只比较场景中的形态变化。
    let diff=0
    for(let y=120;y<height-230;y++)for(let x=width<860?10:280;x<width-10;x++){
      const i=4*(y*width+x)
      if(Math.abs(straight[i]-bent[i])>30&&Math.min(straight[i],bent[i])<155)diff++
    }
    assert.ok(diff>width*height*.002,'金属弯折画面变化不足 '+diff)
    await checkMetal(50,/已屈服/,1)
    await page.uncheck('#damage')
    await checkMetal(50,/损伤关闭/,1)
    await page.click('#reset')
    await page.waitForSelector('#run:enabled')
    await checkStraight()
    await checkDefaults()
    await page.selectOption('#scene','building')
    await page.waitForSelector('header b:has-text("六层楼")')
    assert.equal(await page.inputValue('#threshold'),structure)
    assert.equal(await page.inputValue('#rebarThreshold'),rebar)
    if(width<860)await page.click('#settings')
    await page.uncheck('#rebar')
    await page.click('#run')
    await page.waitForSelector('header small:has-text("无配筋")')
    await page.locator('#seek').press('End')
    await page.waitForSelector('header small:has-text("最大块 38%")',{timeout:15000})
    if(width<860)await page.click('#settings')
    await page.uncheck('#mutual')
    await page.click('#run')
    await page.waitForSelector('#stats:has-text("仅撞地断裂")')
    await page.selectOption('#height','100')
    if(width<860)await page.click('#settings')
    await page.locator('#threshold').press('End')
    await page.click('#run')
    await page.waitForSelector('#stats:has-text("100 米")')
    await page.locator('#seek').press('End')
    await page.waitForTimeout(400)
    assert.match(await stats.textContent(),/· 1 块 · 596447 格/)
    await page.uncheck('#damage')
    await page.click('#run')
    await page.waitForSelector('#stats:has-text("损伤关闭")')
    await page.locator('#seek').press('End')
    await page.waitForTimeout(400)
    assert.match(await stats.textContent(),/· 1 块 · 596447 格/)
    await page.close()
    assert.deepEqual(errors,[])
  }
}finally{await browser.close()}
