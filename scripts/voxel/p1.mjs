import {chromium} from 'playwright'
import {pathToFileURL} from 'node:url'
import {cpus} from 'node:os'
import {writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const browser=await chromium.launch({channel:'chrome'})
const report={cpu:cpus()[0].model,chrome:browser.version(),runs:[]}
try{
  for(let round=0;round<Number(process.argv[3]??3);round++) for(const group of ['mixed','pair']){
    const page=await browser.newPage({offline:true,viewport:{width:1280,height:720}})
    page.on('pageerror',console.error)
    await page.addInitScript(()=>{
      const stack=[]
      window.p1={totals:{},enter(key){stack.push({key,t:performance.now(),nested:0})},leave(){
        const {key,t,nested}=stack.pop(),ms=performance.now()-t
        if(stack.length) stack.at(-1).nested+=ms
        this.totals[key]=(this.totals[key]??0)+ms-nested
      }}
    })
    await page.goto(pathToFileURL('p1.tmp.html').href+'#low&webgl&check&steps&sample')
    await page.waitForSelector('canvas[data-ready=true]',{timeout:90000})
    const run=await page.evaluate(async group=>{
      const ready=performance.now()
      const parts=preview.blueprint.parts
      const beams=parts.filter(p=>p.role==='beam'&&p.material==='metal')
      const ids=[],frames=[],track=[]
      const volume=p=>p.width*p.height*p.depth
      const materials=['glass','wood','brick','concrete','metal']
      const candidates=materials.map(m=>parts.filter(p=>!p.protected && p.material===m &&
        (m!=='metal'||p.role==='beam')).sort((a,b)=>volume(b)-volume(a)))
      const used=new Set()
      const {x,z}=preview.player
      let last=await new Promise(requestAnimationFrame),render=0,cold
      p1.totals={}
      for(let i=0;i<180;i++){
        if(group==='mixed' && i%10===0 && i<150){
          const k=i/10%5
          const p=candidates[k].slice(0,256).find(b=>!used.has(b.id)&&preview.materialStrike(b.id,true)?.hit)
          if(!p) throw Error(materials[k])
          ids.push(p.id)
          used.add(p.id)
        }
        if(group==='pair'&&i===0){
          beams.forEach((p,j)=>{
            ids.push(p.id)
            preview.release(p.id,x,15+Math.floor(j/2)*10+(j%2)*3.6,z,j%2?27:0)
          })
        }
        preview.advance(1)
        if(cold===undefined&&p1.totals.solve!==undefined){cold=p1.totals.solve;p1.totals.solve=0}
        render+=preview.stats().timings.render
        p1.enter('track')
        track.push([...preview.debris].map(d=>[d.serial,...d.worldCenter.toArray(),...Object.values(d.body.rotation())]))
        p1.leave()
        const now=await new Promise(requestAnimationFrame)
        frames.push(now-last)
        last=now
      }
      const ds=[...preview.debris],boxes=ds.flatMap(d=>d.boxes)
      const {splits,impacts,bodies}=preview.stats()
      const state={splits,impacts,bodies,boxes:boxes.length,volume:boxes.reduce((s,b)=>s+volume(b),0),
        bonds:ds.reduce((n,d)=>n+d.material.brokenBonds.length,0),
        bars:ds.flatMap(d=>d.material.rebar).filter(b=>b.broken).length,
        bent:ds.filter(d=>d.material.bend?.yielded).length,broken:ds.filter(d=>d.material.bend?.broken).length,
        poses:track.flat().length}
      frames.sort((a,b)=>a-b)
      return {group,ids,state,ms:{ready,cold,...p1.totals,render,p50:frames[90],p99:frames[178],max:frames.at(-1)}}
    },group)
    console.log(group,run.state,run.ms)
    assert(run.state.poses>0 && run.ms.solve>0)
    if(group==='pair') assert.equal(run.state.broken,40)
    report.runs.push(run)
    await writeFile(process.argv[2],JSON.stringify(report,(_,v)=>typeof v==='number'?+v.toFixed(3):v,2))
    await page.close()
  }
}finally{await browser.close()}
