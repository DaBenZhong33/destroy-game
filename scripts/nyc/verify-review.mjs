import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {launch} from './browser.mjs'
import {comparison} from './comparison.mjs'

// 此专项依赖本机生成的截图。缺少授权照片时，原图栏仍应提供署名和原页链接。
const faces=comparison().flatMap(b=>b.faces)
const browser=await launch()
try {
  for(const [width,height] of [[1440,900],[390,844]]) {
    const page=await browser.newPage({viewport:{width,height},offline:true,hasTouch:width<height})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
    await page.goto(pathToFileURL('checks/nyc/review.html').href)
    assert.equal(await page.locator('#face option').count(),24)
    const check=async name=>{
      await page.evaluate(()=>Promise.all(Array.from(document.images).filter(el=>!el.hidden).map(el=>el.decode())))
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'页面溢出 '+width)
      assert.equal(await page.locator('#game').getAttribute('src'),'views/'+name+'.png')
    }
    await page.screenshot({fullPage:true,path:'checks/nyc/review-'+width+'.png'})
    await page.selectOption('#decision',{label:'需修正'})
    await page.fill('#minutes','2.5')
    await page.fill('#comment','测试记录')
    for(const [i,f] of faces.entries()) {
      await page.selectOption('#face',String(i))
      await page.click('#pose')
      await check(f.photo)
      if(await page.isVisible('#photo')) {
        assert.equal(await page.locator('#photo').getAttribute('src'),'photos/'+f.photo+'.jpg')
        assert.equal(await page.locator('#overlay rect').count(),f.wall.length+(f.refBoxes?.length??0))
      } else {
        assert(await page.isVisible('#absent'))
        assert.equal(await page.locator('#original').getAttribute('href'),await page.locator('#credit').getAttribute('href'))
      }
      assert.equal(await page.isVisible('#top'),f.face==='1158170/o')
      if(f.face==='1158170/o') {
        await page.click('#top')
        await check('1158170-top')
      }
      await page.click('#front')
      await check(f.face.replace('/','-'))
    }
    await page.click('#next')
    assert.equal(await page.inputValue('#face'),'0')
    assert.equal(await page.inputValue('#minutes'),'2.5')
    await page.click('#prev')
    assert.equal(await page.inputValue('#face'),'23')
    for(const [filter,count] of [['超差',5],['无参考',6],['模板',4],['范围内',9],['全部',24]]) {
      await page.selectOption('#filter',filter)
      assert.equal(await page.locator('#face option').count(),count)
    }
    await page.click('#pose')
    await page.check('#zoom')
    assert(await page.locator('#game').evaluate(img=>img.style.transform.includes('scale')))
    await page.uncheck('#boxes')
    assert.equal(await page.locator('#overlay *').count(),0)
    const download=page.waitForEvent('download')
    await page.click('#export')
    const {notes}=JSON.parse(await readFile(await (await download).path(),'utf8'))
    assert.deepEqual(notes.map(n=>n.face),faces.map(f=>f.face))
    assert.deepEqual(notes[0],{face:'330336/o',photo:'D',decision:'需修正',minutes:2.5,comment:'测试记录'})
    assert(notes.slice(1).every(n=>n.minutes===null&&n.decision==='待复核'&&n.comment===''))
    assert.deepEqual(errors,[])
    await page.close()
    console.log(width,'24 面与机位切换、塔顶、筛选、导出和断网检查通过')
  }
} finally {await browser.close()}
