import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {PNG} from 'pngjs'
import {launch} from '../../scripts/nyc/browser.mjs'
import {walkupScene} from '../../src/game/city/types.ts'

const directory=new URL('checks/walkup/',import.meta.url)
await mkdir(directory,{recursive:true})
const browser=await launch()
try {
  for(const [width,height] of [[1280,720],[390,844]]) {
    const page=await browser.newPage({offline:true,viewport:{width,height},hasTouch:width<height})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
    await page.goto(new URL('walkup.html',import.meta.url).href)
    async function shot(key){
      const path=fileURLToPath(new URL(width+'-'+key+'.png',directory))
      await page.screenshot({path})
      const {data}=PNG.sync.read(await page.locator('canvas').screenshot())
      const colors=new Set()
      for(let i=0;i<data.length;i+=92)colors.add(data.readUInt32LE(i))
      assert(colors.size>100,key+' 场景空白')
      assert.deepEqual(errors,[])
      return data
    }
    const start=await shot('floor')
    assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth))
    await page.mouse.move(width*.5,height*.5)
    await page.mouse.down()
    await page.mouse.move(width*.67,height*.62,{steps:5})
    await page.mouse.up()
    assert(!start.equals(await shot('rotate')))
    await page.click('#reset')
    await page.click('#top')
    await page.click('#tags')
    assert.equal(await page.locator('#labels span:visible').count(),11)
    await shot('plan')
    await page.click('#reset')
    await page.click('#stairs')
    await page.click('#tags')
    assert.equal(await page.locator('#labels span:visible').filter({hasText:/上行|下行/}).count(),2)
    const stairs=await shot('stairs')
    await page.click('#walls')
    assert(!stairs.equals(await shot('walls')))
    await page.click('#reset')
    await page.click('nav button[value="5"]')
    assert(!start.equals(await shot('top-floor')))
    await page.click('nav button[value="1"]')
    assert(!start.equals(await shot('shop')))
    await page.click('nav button[value="4"]')
    await page.click('#play')
    await page.waitForSelector('canvas[data-ready="true"]',{timeout:60000})
    assert.equal(await page.locator('canvas').first().getAttribute('data-layout'),walkupScene)
    assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('walkup'),'4')
    await shot('play')
    console.log(width,height,'楼层、旋转、俯视、标注、楼梯、全高墙、进入试装场景通过')
    await page.close()
  }
}finally{await browser.close()}
