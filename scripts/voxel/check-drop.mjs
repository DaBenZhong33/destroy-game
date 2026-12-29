import {chromium} from 'playwright'
import {PNG} from 'pngjs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try{
  for(const [width,height] of [[1200,800],[390,844]]){
    const page=await browser.newPage({viewport:{width,height}})
    page.on('pageerror',e=>console.log(e.message))
    await page.goto(new URL('../../checks/drop.html',import.meta.url).href)
    await page.waitForSelector('#stats small',{timeout:6000})
    const capture=async name=>{
      const {data}=PNG.sync.read(await page.screenshot({path:'checks/drop'+width+name+'.png'}))
      let dark=0
      for(let i=0;i<data.length;i+=4)if(data[i]<150)dark++
      assert.ok(dark>width*height*.06)
      return data
    }
    const before=await capture('start')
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
    assert.match(await stats.textContent(),/\d{3} 块 · 79381 格/)
    assert.match(await page.locator('header b + small').textContent(),/有配筋 · 最大块 89%/)
    assert.match(await stats.textContent(),/互撞复裂 [1-9]\d* 次/)
    await page.selectOption('#scene','glass')
    await page.waitForSelector('header b:has-text("单窗")')
    await page.waitForSelector('#stats:has-text("48 格")')
    const intact=await capture('pane')
    await page.locator('#seek').press('End')
    await page.waitForFunction(()=>/玻璃破碎 [1-9]/.test(document.querySelector('header small').textContent))
    const broken=await capture('shards')
    let moved=0
    for(let i=0;i<broken.length;i+=4)if(Math.abs(intact[i]-broken[i])>20)moved++
    assert.ok(moved>width*height*.01)
    assert.match(await stats.textContent(),/\d{2} 块 · 48 格/)
    await page.selectOption('#scene','building')
    await page.waitForSelector('header b:has-text("六层楼")')
    if(width<860)await page.click('#settings')
    await page.uncheck('#rebar')
    await page.click('#run')
    await page.waitForSelector('header small:has-text("无配筋")')
    await page.locator('#seek').press('End')
    await page.waitForSelector('header small:has-text("最大块 39%")',{timeout:4000})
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
    assert.match(await stats.textContent(),/· 1 块 · 79381 格/)
    await page.uncheck('#damage')
    await page.click('#run')
    await page.waitForSelector('#stats:has-text("损伤关闭")')
    await page.locator('#seek').press('End')
    await page.waitForTimeout(400)
    assert.match(await stats.textContent(),/· 1 块 · 79381 格/)
    await page.close()
  }
}finally{await browser.close()}
