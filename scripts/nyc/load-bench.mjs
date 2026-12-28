import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {cpus,release} from 'node:os'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {parseArgs} from 'node:util'
import {gzipSync} from 'node:zlib'
import {chromium} from 'playwright'
import {protocol,sample} from './load-route.mjs'

const {values:{out,diagnostic}}=parseArgs({options:{out:{type:'string'},diagnostic:{type:'boolean'}}})
assert.match(out,/^[\w-]+$/)
const url=pathToFileURL('纽约街角-预览.html')
url.hash='check&sample&low&bench'
const sha=async file=>createHash('sha256').update(await readFile(file)).digest('hex')
const version={head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
  preview:await sha(url),route:await sha('scripts/nyc/load-route.mjs')}
const dir='checks/v213-'+out
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--enable-precise-memory-info']})
try {
  const hardware={cpu:cpus()[0].model,os:release(),chrome:browser.version(),node:process.version}
  console.log({dir,hardware,version})
  for(const load of protocol.loads)for(let round=1;round<=(diagnostic?1:3);round++) {
    const page=await browser.newPage({offline:true,viewport:{width:1280,height:720}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
    await page.goto(url.href)
    const canvas=page.locator('canvas[data-ready]')
    await canvas.waitFor({timeout:60000})
    const info=await canvas.evaluate(c=>({...c.dataset,width:c.width,height:c.height,
      buildings:[...preview.buildingLoads.keys()].length}))
    assert(info.ready==='true'&&info.quality==='low'&&info.width===1280&&info.height===720&&
      info.layout==='orchard20-5'&&info.buildings===20&&info.backend==='webgpu'&&info.adapter&&
      !/swiftshader|llvmpipe|software|warp\b/i.test(info.adapter)&&info.fallback==='false',JSON.stringify({info,errors}))
    const cdp=await page.context().newCDPSession(page)
    await cdp.send('HeapProfiler.collectGarbage')
    const baseHeap=await page.evaluate(()=>performance.memory.usedJSHeapSize)
    const started=new Date().toISOString()
    const result=await page.evaluate(sample,{protocol,load})
    result.initial.gc=baseHeap
    await cdp.send('HeapProfiler.collectGarbage')
    result.rebuilt.gc=await page.evaluate(()=>performance.memory.usedJSHeapSize)
    await page.close()
    const data={version,started,hardware,info,load,round,protocol,diagnostic:!!diagnostic,errors,...result}
    await writeFile(dir+'/'+load+'-'+round+'.json.gz',gzipSync(JSON.stringify(data)))
    const {frames,steps,hits,firstRest,final,rebuilt}=result
    console.log(load,round,JSON.stringify({frames:frames.length,steps:steps.length,miss:hits.filter(h=>!h.ok),
      firstRest,final,rebuilt,errors,last:steps.at(-1)}))
  }
} finally {
  await browser.close()
}
