import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {cpus} from 'node:os'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'

const baseline=JSON.parse(await readFile('docs/nyc/p2-after.json','utf8'))
const digest=data=>createHash('sha256').update(data).digest('hex')
const reference=JSON.parse(await readFile('docs/nyc/p3-before.json','utf8'))
const file='checks/p3.html'
const browser=await chromium.launch({channel:'chrome'})
const report={cpu:cpus()[0].model,chrome:browser.version(),sha256:digest(await readFile(file)),runs:[]}
const quantile=(xs,p)=>xs.toSorted((a,b)=>a-b)[Math.ceil(xs.length*p)-1]
const round=(_,v)=>typeof v==='number'?+v.toFixed(3):v
try{
  for(let r=0;r<Number(process.argv[3]??3);r++)for(const group of ['mixed','pair']){
    const {ids,state:expected}=baseline.runs.find(run=>run.group===group)
    const page=await browser.newPage({offline:true,viewport:{width:1280,height:720}})
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    await page.addInitScript(()=>{
      const frames=[],keys=[]
      window.observe={frames,keys,origin:performance.timeOrigin}
      window.addEventListener('keydown',e=>{
        if(/^Digit[12]$/.test(e.code))keys.push({tool:+e.code.at(-1)-1,time:e.timeStamp})
      },true)
      window.p3Frame=(t,tick,render)=>{
        const now=performance.now()
        window.observe.ready??=now
        frames.push({t,end:performance.timeOrigin+now,tick,render})
        const key=keys.at(-1)
        if (!key) return
        if(key.ms===undefined && document.querySelector('[data-tool="'+key.tool+'"]').getAttribute('aria-pressed')==='true')
          key.ms=now-key.time
        if(key.ack===undefined && preview.thread.tool===key.tool && preview.thread.stepTime>=key.time)
          key.ack=now-key.time
      }
    })
    await page.goto(pathToFileURL(file).href+'#low&webgl&check&sample')
    await page.waitForFunction(()=>window.observe.frames.length>=10,null,{timeout:90000})
    assert.equal(await page.locator('canvas').getAttribute('data-physics'),'worker')
    assert.equal(page.workers().length,1)
    const [solver]=page.workers()
    await solver.evaluate(options=>globalThis.p3.start(options),{group,ids})
    const first=performance.now()
    for(let i=0;i<12;i++){
      const delay=first+i*225-performance.now()
      if(delay>0)await page.waitForTimeout(delay)
      await page.keyboard.press(i%2?'Digit1':'Digit2')
      await page.waitForFunction(n=>window.observe.keys[n]?.ms!==undefined && window.observe.keys[n].ack!==undefined,i,{timeout:5000})
    }
    const {state,times,tick,cold,ms,track,ownership}=await solver.evaluate(async()=>{
      const start=performance.now()
      while(!globalThis.p3.result){
        if(performance.now()-start>15000)throw Error('未完成 180 步')
        await new Promise(resolve=>setTimeout(resolve,20))
      }
      return globalThis.p3.result
    })
    await page.waitForFunction(tick=>window.observe.frames.at(-1).tick>=tick,tick)
    const {ready,frames,keys,origin}=await page.evaluate(()=>window.observe)
    const start=times[0],stop=frames.findIndex(f=>f.tick>=tick)
    const seen=frames.slice(frames.findLastIndex(f=>f.end<start),stop+1)
    const gaps=seen.slice(1).map((f,i)=>f.t-seen[i].t)
    const inputs=keys.filter(k=>k.time+origin>=start && k.time+origin<=times.at(-1)).map(k=>k.ms)
    const confirmed=keys.map(k=>k.ack)
    const run={group,thread:'worker',ids,state,track:digest(track),ownership:digest(ownership),
      frames:gaps.length,ms:{ready,wall:times.at(-1)-start,shown:seen.at(-1).end-start,
        peakLag:Math.max(...times.map((t,i)=>t-start-i*1000/60)),cold,...ms,
        render:seen.slice(1).reduce((sum,f)=>sum+f.render,0),
        p50:quantile(gaps,.5),p95:quantile(gaps,.95),p99:quantile(gaps,.99),max:Math.max(...gaps),
        input50:quantile(inputs,.5),input95:quantile(inputs,.95),
        confirmed50:quantile(confirmed,.5),confirmed95:quantile(confirmed,.95)},inputs,confirmed}
    console.log(group,JSON.stringify(run.ms,round),run.frames)
    assert.deepEqual(errors,[])
    assert.equal(times.length,181)
    assert(Math.abs(run.ms.wall-3000)<=2*1000/60,'三秒窗口末端偏离超过两个固定步')
    assert(confirmed.length===12 && confirmed.every(n=>n>=0))
    assert(gaps.length>0 && inputs.length===12 && inputs.every(n=>n>=0) && ms.solve>0 && cold>=0)
    assert.deepEqual(JSON.parse(JSON.stringify(state,round)),expected)
    const prior=reference.runs.find(other=>other.group===group)
    assert.deepEqual([run.track,run.ownership],[prior.track,prior.ownership])
    report.runs.push(run)
    await writeFile(process.argv[2]??'checks/p3.json',JSON.stringify(report,round,2)+'\n')
    await page.close()
  }
}finally{await browser.close()}
