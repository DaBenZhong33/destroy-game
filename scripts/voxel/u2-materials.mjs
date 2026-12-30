import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {cpus} from 'node:os'
import {pathToFileURL} from 'node:url'
import {writeFile} from 'node:fs/promises'

const scenes=['corner','sample','sample&custom','sample&walkup=2','tower','portal']
  .filter(scene=>!process.argv[2] || scene.includes(process.argv[2]))
const file=pathToFileURL('纽约街角-预览.html').href
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})
const report={cpu:cpus()[0].model,browser:browser.version(),scenes:[],corrections:[]}
try {
  for (const scene of scenes) {
    console.log('U2 audit '+scene)
    const page=await browser.newPage({offline:true,viewport:{width:1280,height:720}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    const ready=()=>page.waitForSelector('canvas[data-ready=true]',{timeout:90000})
    const model=['tower','portal'].includes(scene)
    if (model) {
      await page.goto(file+'#check')
      await ready()
      await page.click('#pause')
      await page.click('#model-import')
      if (scene==='tower') await page.click('#model-example')
      else await page.locator('#model-file').setInputFiles('examples/portal.obj')
      await Promise.all([page.waitForEvent('load'),page.click('#model-start')])
      await ready()
      await page.goto('about:blank')
    }
    await page.goto(file+'#low&webgl&check&steps&'+(model?'model':scene))
    await ready()
    const result=await page.evaluate(()=>{
      const index=new Map(preview.blueprint.parts.map(p=>[p.id,p]))
      const rows=preview.materialAudit().filter(p=>!index.get(p.id)?.protected)
      const allowed=['glass','wood','brick','concrete','metal','fabric']
      const missing=rows.filter(r=>!allowed.includes(r.material))
      const fallback=rows.filter(r=>r.source==='default')
      const probeIds=[]
      for (const material of ['glass','wood','brick','concrete','metal']) {
        const row=rows.filter(r=>r.material===material && (material!=='metal' || r.role==='beam'))
          .sort((a,b)=>(b.width??0)*(b.height??0)*(b.depth??0)-(a.width??0)*(a.height??0)*(a.depth??0))[0]
        if (row) probeIds.push(row.id)
      }
      const probes=probeIds.map(id=>preview.materialProbe(id,30))
      const strikes=[]
      for (const material of ['glass','wood','brick','concrete','metal']) {
        const candidates=rows.filter(r=>r.material===material && (material!=='metal' || r.role==='beam'))
          .sort((a,b)=>(b.width??0)*(b.height??0)*(b.depth??0)-(a.width??0)*(a.height??0)*(a.depth??0))
        for (const row of candidates.slice(0,64)) {
          const strike=preview.materialStrike(row.id)
          if (strike?.hit) { strikes.push({...strike,material}); break }
        }
      }
      return {parts:rows.length,materials:Object.fromEntries(allowed.map(m=>[m,rows.filter(r=>r.material===m).length])),
        responses:Object.fromEntries([...new Set(rows.map(r=>r.response))].map(m=>[m,rows.filter(r=>r.response===m).length])),
        missing:missing.map(r=>r.id),fallback:fallback.map(r=>r.id),probeIds,probes,strikes}
    })
    assert.deepEqual(errors,[])
    assert.equal(result.missing.length,0,scene+'存在未识别材质')
    assert(result.probes.every(Boolean),scene+'材质规则探针缺失')
    console.log(scene,result.responses,result.strikes.map(s=>s.material))
    if(scene.startsWith('sample')){
      assert.equal(result.responses['metal-beam'],20)
      assert(result.probes.some(p=>p.response==='metal-beam'&&p.groups>1&&p.state.bend.broken))
    }
    assert(result.strikes.length>=(scene==='portal'?1:2) && result.strikes.every(r=>r.rebuilt),scene+'材质正式实击或重建失败')
    if(scene==='portal') assert.equal(result.materials.concrete,result.parts)
    else assert(result.probes.some(p=>p.response==='glass'&&p.groups>1),scene+'玻璃未产生物理分组')
    if(scene!=='portal') assert(result.probes.some(p=>p.response==='wood'&&p.groups>1),scene+'木材未产生物理分组')
    if(scene==='sample'){
      result.drops=await page.evaluate(id=>{
        const g=preview,v=g.voxelCheck
        return [4,13,26].map(speed=>{
          g.rebuild()
          v.split(id,'x',-10000)
          const d=[...g.debris].find(d=>d.boxes[0].id===id)
          const height=g.ground(0,0)+d.boxes[0].height/2+speed*.13
          d.body.setTranslation({x:0,y:height,z:0},true)
          d.body.setLinvel({x:0,y:-speed,z:0},true)
          for(let i=0;i<18 && g.debris.has(d);i++) g.advance(1)
          const pieces=[...g.debris].filter(d=>d.boxes[0].id===id)
          const states=pieces.map(d=>d.material.bend)
          const hits=pieces.map(piece=>{
            const b=piece.boxes[Math.floor(piece.boxes.length/2)]
            const center=piece.center.clone().copy(b).applyMatrix4(piece.matrix)
            const from=center.clone().setY(center.y+1).toArray(),aim=center.toArray()
            const hit=g.aim(from,aim,0)
            return hit?.serial===piece.serial && v.strike(from,aim,true)
          })
          return {speed,states,hits}
        })
      },result.probes.find(p=>p.response==='metal-beam').id)
      console.log(JSON.stringify(result.drops))
      const [low,bent,broken]=result.drops
      assert(!low.states[0]?.yielded && bent.states[0]?.yielded && !bent.states[0].broken)
      assert(broken.states.length===2 && broken.states.every(s=>s.broken))
      assert(result.drops.every(d=>d.hits.every(Boolean)))
    }
    report.scenes.push({scene,...result})
    await page.close()
  }
  report.corrections=[
    {rule:'glass',before:'统一残骸阈值',after:'2.4 m/s 接触分裂，脱离时不自碎，碎片保留原盒'},
    {rule:'wood',before:'通用切削',after:'按最长轴推断木纹并沿横向分组'},
    {rule:'brick',before:'通用切削',after:'优先沿水平灰缝分组，砖体继续走普通切削'},
    {rule:'concrete/rebar/metal',before:'通用残骸分裂',after:'保留局部崩落、配筋和金属梁专用入口'},
  ]
  await writeFile('checks/u2-materials.json',JSON.stringify(report,null,2)+'\n')
  console.log(JSON.stringify({scenes:report.scenes.map(s=>[s.scene,s.parts]),file:'checks/u2-materials.json'}))
} finally { await browser.close() }
