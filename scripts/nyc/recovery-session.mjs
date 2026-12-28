import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdir,mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises'
import {basename,dirname,join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'
import {sampleScene,customScene} from '../../src/game/city/types.ts'

const file='纽约街角-预览.html'
const channel=process.env.BROWSER_CHANNEL||'chrome'
const hash=data=>createHash('sha256').update(data).digest('hex')
export const previewHash=hash(await readFile(file))
// 按预览归档，旧候选及失败记录不随下一轮取证被替换。
export const archive='docs/nyc/recovery/'+previewHash.slice(0,12)
export const dir=process.argv.includes('--record')?archive:'checks/recovery'
export async function record(name,result) {
  await mkdir(dir,{recursive:true})
  await writeFile(join(dir,name+'.json'),JSON.stringify({previewHash,channel,...result},null,2)+'\n')
}

// 信号 0 只查进程是否存在。等待实际退出后才允许用同一配置目录再启动。
async function confirmExit(pid) {
  for(let i=0;i<100;i++) {
    try {process.kill(pid,0)}
    catch(e) {if(e.code==='ESRCH')return;throw e}
    await delay(50)
  }
  throw Error('浏览器主进程仍在运行 '+pid)
}

export async function isolated(run) {
  const base=await realpath('.')
  await mkdir('checks',{recursive:true})
  const temp=await realpath('checks')
  assert.equal(dirname(temp),base)
  const profile=await mkdtemp(join(temp,'recovery-profile-'))
  const boots=[]
  async function boot(callback) {
    const context=await chromium.launchPersistentContext(profile,{
      channel,offline:true,acceptDownloads:true,viewport:{width:960,height:540}
    })
    const browser=context.browser(),errors=[]
    let pid
    try {
      const cdp=await browser.newBrowserCDPSession()
      const info=await cdp.send('SystemInfo.getProcessInfo')
      pid=info.processInfo.find(p=>p.type==='browser')?.id
      assert(Number.isInteger(pid)&&pid>0)
      await cdp.detach()
      const page=context.pages()[0]??await context.newPage()
      page.on('pageerror',e=>errors.push(e.message))
      page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
      context.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
      async function load(scene=sampleScene) {
        const url=pathToFileURL(file)
        url.hash='check&steps&low'+(scene==='orchard-1'?'':'&sample')+(scene===customScene?'&custom':'')
        // 切换 hash 本身不一定触发重新装配。
        if(page.url()!=='about:blank')await page.goto('about:blank')
        await page.goto(url.href)
        await page.locator('canvas[data-ready=true]').waitFor({timeout:60000})
        assert.equal(await page.locator('canvas').getAttribute('data-layout'),scene)
        assert.equal(await page.locator('canvas').getAttribute('data-backend'),'webgpu')
      }
      await load()
      const result=await callback(page,load)
      assert.deepEqual(errors,[])
      return result
    } finally {
      await context.close()
      if(pid) {
        await confirmExit(pid)
        boots.push({pid,version:browser.version(),exited:true})
      }
    }
  }
  try {
    const result=await run(boot)
    assert(boots.length>=2)
    return {boots,...result}
  } finally {
    const resolved=await realpath(profile)
    assert(dirname(resolved)===temp&&basename(resolved).startsWith('recovery-profile-')&&resolved===profile)
    await rm(resolved,{recursive:true,maxRetries:5})
  }
}

export async function exported(page) {
  await page.locator('#pause').click()
  const [download]=await Promise.all([page.waitForEvent('download',{timeout:5000}),page.locator('#save-export').click()])
  const bytes=await readFile(await download.path())
  await page.bringToFront()
  await page.locator('#resume').click()
  return {sha256:hash(bytes),value:JSON.parse(bytes.toString('utf8'))}
}
