import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {pathToFileURL} from 'node:url'

const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})
try {
  const page=await browser.newPage()
  await page.addInitScript(()=>{
    window.opened=[]
    const open=indexedDB.open.bind(indexedDB)
    indexedDB.open=(name,...args)=>{opened.push(name);return open(name,...args)}
  })
  await page.goto(pathToFileURL('纽约街角-预览.html').href+'#check')
  for(let n=0;n<2;n++){
    await page.waitForSelector('canvas[data-ready=true]')
    await page.click('#pause')
    assert.equal(await page.locator('[id^=save-]').count(),0)
    await page.click('#resume')
    await page.keyboard.press('KeyR')
    assert.deepEqual(await page.evaluate(()=>opened.filter(name=>name!=='voxel-workshop-v2')),[])
    const value=await page.evaluate(seed=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('nyc-orchard-v3')
      req.onupgradeneeded=()=>req.result.createObjectStore('saves')
      req.onerror=()=>reject(req.error)
      req.onsuccess=()=>{
        const tx=req.result.transaction('saves','readwrite'), store=tx.objectStore('saves')
        if(seed) store.put('legacy','manual')
        const read=store.get('manual')
        tx.oncomplete=()=>{req.result.close();resolve(read.result)}
      }
    }),n===0)
    assert.equal(value,'legacy')
    if(!n) await page.reload()
  }
} finally {await browser.close()}
