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
    assert.equal(await page.locator('#building option').count(),20)
    assert.equal(await page.locator('#building').inputValue(),'b127667-v1')
    async function shot(key){
      const path=fileURLToPath(new URL(width+'-'+key+'.png',directory))
      await page.screenshot({path})
      const {data}=PNG.sync.read(await page.locator('canvas').screenshot())
      const colors=new Set()
      for(let i=0;i<data.length;i+=92)colors.add(data.readUInt32LE(i))
      assert(colors.size>100,key+' 场景空白')
      assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),key+' 超出视口')
      assert.deepEqual(errors,[])
      return data
    }
    const start=await shot('floor')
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
    await page.click('nav button[value="2"]')
    await page.click('#tags')
    for(const id of await page.locator('#building option').evaluateAll(nodes=>nodes.map(n=>n.value))){
      await page.selectOption('#building',id)
      const query=new URLSearchParams(new URL(await page.locator('#play').evaluate(a=>a.href)).hash.slice(1))
      assert.equal(query.get('building'),id)
      assert.equal(query.get('walkup'),'2')
      assert(await page.locator('#labels span:visible').count()>=5,id+' 房间标注缺失')
      if(id==='b284703-v1')assert.equal(await page.locator('#labels span:visible').filter({hasText:'客厨'}).count(),2)
      if(['b284703-v1','b509883-v1','b122442-v1'].includes(id))await shot(id)
    }
    await page.click('#stairs')
    for(const id of ['b122442-v1','b509883-v1']){
      await page.selectOption('#building',id)
      assert.equal(await page.locator('#labels span:visible').filter({hasText:/上行|下行/}).count(),2)
      assert.equal(await page.locator('#labels span:visible').count(),3)
      await shot(id+'-stairs')
    }
    await page.selectOption('#building','b1158170-v1')
    await page.selectOption('#level','16')
    assert.equal(await page.getByText('上行',{exact:true}).count(),0)
    assert(await page.getByText('下行',{exact:true}).isVisible())
    await shot('sixteen')
    await page.selectOption('#building','b284703-v1')
    assert.equal(await page.locator('nav button[aria-pressed=true]').getAttribute('value'),'5')
    const site=width>height?'b1158170-v1':'b509883-v1'
    const level=width>height?'16':'4'
    await page.selectOption('#building',site)
    if(width>height)await page.selectOption('#level',level)
    else await page.click('nav button[value="4"]')
    await page.click('#play')
    await page.waitForSelector('canvas[data-ready="true"]',{timeout:60000})
    assert.equal(await page.locator('canvas').first().getAttribute('data-layout'),walkupScene)
    const query=new URLSearchParams(new URL(page.url()).hash.slice(1))
    assert.equal(query.get('walkup'),level)
    assert.equal(query.get('building'),site)
    assert((await page.title()).includes(site.slice(1,-3)))
    await shot('play')
    console.log(width,height,'20 栋切换、楼层、旋转、俯视、标注、楼梯、全高墙、进入试装场景通过')
    await page.close()
  }
}finally{await browser.close()}
