import {chromium} from 'playwright'
import {PNG} from 'pngjs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try{
  for(const name of ['six','six-control'])for(const [width,height] of [[900,600],[390,844]]){
    const page=await browser.newPage({viewport:{width,height}})
    page.on('pageerror',e=>console.log(e.message))
    await page.goto(new URL('../../checks/'+name+'.html',import.meta.url).href)
    await page.waitForSelector('canvas',{timeout:5000})
    const capture=async name=>{
      const {data}=PNG.sync.read(await page.screenshot({path:'checks/'+width+name+'.png'}))
      let dark=0
      for(let i=0;i<data.length;i+=4)if(data[i]<150)dark++
      assert.ok(dark>width*height*.06)
      return data
    }
    const before=await capture(name+'start')
    await page.click('button[title="播放"]')
    await page.waitForFunction(()=>Number(document.querySelector('input').value)>10)
    await page.locator('input').press('End')
    await page.waitForTimeout(600)
    const after=await capture(name+'end')
    assert.equal(await page.locator('strong').textContent(),'1 块 · 撞损 '+(name==='six'?540:0)+' 格')
    let changed=0
    for(let i=0;i<after.length;i+=4)if(Math.abs(before[i]-after[i])>20)changed++
    assert.ok(changed>width*height*.02)
    console.log(width,changed)
    await page.close()
  }
}finally{await browser.close()}
