import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'
import {sampleScene,walkupScene} from '../../src/game/city/types.ts'

export const launch=()=>chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})

export async function streetPage(browser,{webgl=false,width=1280,height=720,sample=true,low=false,steps=false,sync=false,walkup=false}={}) {
  const touch=width<height
  const page=await browser.newPage({viewport:{width,height},hasTouch:touch,offline:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  const url=pathToFileURL('纽约街角-预览.html')
  url.hash='check'+(sample?'&sample':'')+(webgl?'&webgl':'')+(low?'&low':'')+(steps?'&steps':'')+(sync?'&sync':'')
  if(walkup)url.hash+='&walkup=2'
  const backend=webgl?'webgl2':'webgpu'
  const check=()=>assert.deepEqual(errors,[])
  async function ready(layout=sampleScene) {
    await page.waitForSelector('canvas[data-ready][data-layout="'+layout+'"],canvas[data-ready="false"]',{timeout:60000})
    check()
    const state=await page.locator('canvas').evaluate(el=>({...el.dataset}))
    assert.equal(state.ready,'true')
    assert.equal(state.layout,layout)
    assert.equal(state.backend,backend)
    if(!webgl)assert.equal(state.fallback,'false')
    return state
  }
  async function press(selector) {
    const item=page.locator(selector)
    if(touch)await item.tap()
    else await item.click()
  }
  await page.goto(url.href)
  const state=await ready(walkup?walkupScene:sample?sampleScene:'orchard-1')
  return {page,ready,press,check,state,name:backend+'-'+width}
}
