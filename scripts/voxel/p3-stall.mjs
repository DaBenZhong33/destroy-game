import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'

const baseline=JSON.parse(await readFile('docs/nyc/p3-before.json','utf8'))
const digest=data=>createHash('sha256').update(data).digest('hex')
const browser=await chromium.launch({channel:'chrome'})
try{
  for(const group of ['mixed','pair']){
    const reference=baseline.runs.find(run=>run.group===group)
    const page=await browser.newPage({offline:true,viewport:{width:1280,height:720}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(()=>{
      window.drawn=[]
      window.p3Frame=(_,tick)=>drawn.push({tick,time:performance.timeOrigin+performance.now()})
    })
    await page.goto(pathToFileURL('checks/p3.html').href+'#low&webgl&check&sample')
    await page.waitForFunction(()=>drawn.length>=10,null,{timeout:90000})
    assert.equal(await page.locator('canvas').getAttribute('data-physics'),'worker')
    assert.equal(page.workers().length,1)
    const [worker]=page.workers()
    await worker.evaluate(input=>globalThis.p3.start(input),{group,ids:reference.ids})
    // 阻塞主线程后无法确认显示帧。只有物理线程在此期间仍可推进。
    const block=await page.evaluate(()=>{
      const before=preview.tick,start=performance.now()
      while(performance.now()-start<600){}
      return {before,after:preview.tick,start:performance.timeOrigin+start,end:performance.timeOrigin+performance.now()}
    })
    assert.equal(block.after,block.before)
    const result=await worker.evaluate(async()=>{
      const start=performance.now()
      while(!globalThis.p3.result){
        if(performance.now()-start>15000)throw Error('物理线程未完成求解')
        await new Promise(resolve=>setTimeout(resolve,20))
      }
      return globalThis.p3.result
    })
    const {times,tick,track,ownership}=result
    assert.equal(times.length,181)
    const completed=times.slice(1).filter(t=>t>=block.start && t<=block.end).length
    assert(completed>=30,'主线程停顿 600 毫秒期间物理步数不足 '+completed)
    assert.equal(digest(track),reference.track)
    assert.equal(digest(ownership),reference.ownership)
    await page.waitForFunction(t=>drawn.at(-1).tick>=t,tick)
    const endTick=tick-180+times.findLastIndex(t=>t<=block.end)
    const shown=await page.evaluate(endTick=>{
      const shape=p=>[p.id,p.x,p.y,p.z,p.width,p.height,p.depth,p.material]
      const frame=drawn.find(f=>f.tick>=endTick)
      return {time:frame.time,missing:[...preview.missing],
        fixed:[...preview.remnants].map(([id,bs])=>[id,bs.map(shape)]),
        loose:[...preview.debris].map(d=>[d.serial,d.boxes.map(shape),d.material])}
    },endTick)
    assert(shown.time>=block.end)
    const expected=JSON.parse(ownership)
    const byId=([a],[b])=>a<b?-1:a>b?1:0
    assert.deepEqual(shown.missing.sort(),expected.missing.sort())
    for(const key of ['fixed','loose']){
      const actual=JSON.parse(JSON.stringify(shown[key])).sort(byId)
      const wanted=expected[key].sort(byId)
      assert.equal(actual.length,wanted.length)
      actual.forEach((entry,i)=>assert.deepEqual(entry,wanted[i],group+' 显示端归属不一致 '+entry[0]))
    }
    assert.deepEqual(errors,[])
    console.log(group,{completed,delayMs:+(shown.time-block.end).toFixed(2),bodies:shown.loose.length})
    await page.close()
  }
}finally{await browser.close()}
