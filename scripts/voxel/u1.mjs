import {recheck} from './u1-recheck.mjs'
import {chromium} from 'playwright'
import {PNG} from 'pngjs'
import {pathToFileURL} from 'node:url'
import {cpus} from 'node:os'
import {writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

function verify(scene) {
  const w=window.preview, v=w.voxelCheck
  const parts=w.blueprint.parts.filter(p=>!p.protected)
  const axes=['x','y','z'], sizes=['width','height','depth']
  const log={scene,parts:parts.length,buildings:new Set(parts.filter(p=>p.role).map(p=>p.id.split('/')[1])).size,
    cells:0,errors:[],hits:[],ms:{}}
  function check(ok,why) { if(!ok) throw Error(scene+' '+why) }
  function timed(name,f) {
    const t=performance.now()
    const result=f()
    log.ms[name]=+(performance.now()-t).toFixed(2)
    return result
  }
  function scan() {
    const claim=v.claim()
    let total=0
    for(const p of parts) {
      const boxes=w.missing.has(p.id)?[]:w.remnants.get(p.id)??[p]
      const expected=v.sources(p).reduce((n,b)=>n+v.occupancy(b).count,0)
      let actual=0
      for(const b of boxes) {
        const g=v.occupancy(b)
        actual+=g.count
        if(!claim(p.id,b)||b.grid&&b.grid.pitch!==.1||!axes.every((a,i)=>{
          const d=g[a]
          return d.count===Math.max(1,Math.ceil(b[sizes[i]]*10-1e-8)) &&
            Math.abs(d.surface(d.count)-b[a]-b[sizes[i]]/2)<1e-7 &&
            Math.abs(d.face(d.count)-d.face(d.count-1)-.1)<1e-7 &&
            Math.abs(d.center(d.count-1)-d.center(0)-(d.count-1)*.1)<1e-7
        })) log.errors.push(p.id)
      }
      if(actual!==expected) log.errors.push(p.id)
      total+=actual
    }
    check(!log.errors.length,'异常 '+log.errors.length+' '+log.errors.slice(0,10))
    return total
  }
  log.cells=timed('scan',scan)
  const sample=scene.startsWith('sample')
  if(sample) check(log.buildings===20,'楼数 '+log.buildings)
  const categories=w.blueprint.yard ? {model:p=>p.grid} : {
    wall:p=>p.kind==='wall'||p.role==='wall',
    door:p=>sample?p.role==='door':p.id.startsWith('shell/threshold'),
    window:p=>sample?p.role==='window'&&p.material==='glass':p.id==='shell/window/front/0/lower',
    stairs:p=>p.kind==='step',
    furniture:p=>p.kind==='furniture',
    finish:p=>sample?p.flooring:p.kind==='fixture'&&!p.id.startsWith('prop/'),
    street:p=>/^prop\/(?!car)/.test(p.id),
    car:p=>/^prop\/car/.test(p.id),
    road:p=>p.id.startsWith('road/'),
    ...(sample?{print:p=>p.pixelPitch,inside:p=>p.kind==='wall'&&p.id.startsWith('orchard-')}:{})
  }
  function ray(p,kind) {
    const g=v.occupancy(p)
    const aim=axes.map(a=>g[a].sample(Math.floor(g[a].count/2)))
    for(const i of [2,0,1]) for(const sign of [1,-1]) {
      const from=[...aim]
      from[i]=p[axes[i]]+sign*(p[sizes[i]]/2+.03)
      const h=w.aim(from,aim,0)
      if(h?.allowed && h.kind===kind && h.id===p.id && Math.abs(h.distance-.03)<1e-4) return {from,aim}
    }
  }
  function target(test) {
    for(const p of parts) if(test(p)&&!p.profile&&!w.missing.has(p.id)&&!w.remnants.has(p.id)) {
      const r=ray(p,'fixed')
      if(r) return {p,...r}
    }
  }
  function state(id) {
    const claim=v.claim()
    const list=[]
    let count=0
    function add(b,type) {
      check(claim(id,b),id+' 重叠或离格')
      count+=v.occupancy(b).count
      list.push([type,...[...axes,...sizes].map(k=>+b[k].toFixed(7))].join(','))
    }
    for(const b of w.surfaces) if(b.id===id) add(b,'fixed')
    for(const d of w.debris) for(const b of d.boxes) if(b.id===id) {
      check(d.body.numColliders()===d.boxes.length,id+' 碰撞体')
      add(b,'debris')
    }
    return {count,boxes:list.sort().join(';')}
  }
  function hit(name,id,r,n=1) {
    const before=state(id).count
    timed(name,()=>{for(let i=0;i<n;i++) check(v.strike(r.from,r.aim),id+' 未命中')})
    const after=state(id).count
    check(before-after===1,id+' '+name+' 占格 '+before+' -> '+after)
    const next=w.aim(r.from,r.aim,0)
    check(!next||next.id!==id||next.distance>.03001,id+' 未开孔')
    log.hits.push({name,id,from:r.from,aim:r.aim,n,before,after})
  }
  for(const [name,test] of Object.entries(categories)) {
    const t=target(test)
    check(t,name+' 无实击目标')
    hit(name,t.p.id,t,name==='road'||name==='door'&&!sample?2:1)
    if(name==='window'&&!sample) check(log.hits.at(-1).before===100,'原街角真窗初始占格')
  }
  const ids=log.hits.map(h=>h.id)
  function restore(label,ids) {
    const snapshot=JSON.parse(JSON.stringify(v.capture()))
    check(v.valid(snapshot)&&!v.valid({...snapshot,version:2}),label+' 档案校验')
    const before=ids.map(state)
    timed(label,()=>v.apply(snapshot))
    for(const [i,id] of ids.entries()) check(state(id).boxes===before[i].boxes,label+' '+id+' 读档差异')
  }
  restore('load',ids)
  timed('reset',()=>v.apply(null))
  check(scan()===log.cells,'重建')
  const t=target(p=>(p.grid||/^prop\/car/.test(p.id))&&Math.max(p.width,p.height,p.depth)>.5)
  check(t,'分裂目标')
  const {p}=t,id=p.id
  const axis=axes[sizes.indexOf(sizes.reduce((a,b)=>p[a]>p[b]?a:b))]
  const plane=p[axis]+.017
  const count=state(id).count
  const groups=timed('split',()=>v.split(id,axis,plane))
  log.split={axis,plane,groups,id}
  check(groups===2&&state(id).count===count,'分裂 '+id)
  function rehit(name) {
    const r=[...w.debris].flatMap(d=>d.boxes).filter(b=>b.id===id).map(b=>ray(b,'debris')).find(Boolean)
    check(r,id+' 残骸射线')
    hit(name,id,r)
  }
  rehit('debris')
  restore('reload',[id])
  rehit('again')
  v.apply(null)
  check(!w.debris.size&&scan()===log.cells,'二次重建')
  return log
}

const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})
const report={cpu:cpus()[0].model,browser:browser.version(),scenes:[]}
const file=pathToFileURL('纽约街角-预览.html').href
try {
  for(const scene of ['corner','sample','sample&custom','sample&walkup=2','tower','portal']) {
    if(process.argv[2]&&!scene.includes(process.argv[2])) continue
    const page=await browser.newPage({offline:true,viewport:{width:1280,height:720}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    const ready=()=>page.waitForSelector('canvas[data-ready=true]',{timeout:90000})
    const model=['tower','portal'].includes(scene)
    if(model) {
      await page.goto(file+'#check')
      await ready()
      await page.click('#pause')
      await page.click('#model-import')
      if(scene==='tower') await page.click('#model-example')
      else await page.locator('#model-file').setInputFiles('examples/portal.obj')
      await Promise.all([page.waitForEvent('load'),page.click('#model-start')])
      await ready()
    }
    if(model) await page.goto('about:blank')
    const start=performance.now()
    await page.goto(file+'#check&steps&'+(model?'model':scene))
    await ready()
    const boot=Math.round(performance.now()-start)
    const png=PNG.sync.read(await page.screenshot())
    assert(new Set(png.data).size>100)
    const result=await page.evaluate(verify,scene)
    const probe=await page.evaluate(()=>{
      const w=preview, dialog=document.querySelector('dialog')
      dialog.showModal()
      dialog.style.visibility='hidden'
      const axes=['x','y','z'], sizes=['width','height','depth']
      for(const b of w.surfaces) {
        if(b.protected || !(b.grid||b.id.startsWith('road/'))) continue
        if(b.grid && Math.abs(b.y-1.64)>=b.height/2-.005) continue
        const g=w.voxelCheck.occupancy(b)
        for(const i of b.grid?[2,0,1]:[1]) {
          const aim=axes.map(a=>g[a].sample(Math.floor(g[a].count/2)))
          if(b.grid) aim[1]=1.64
          const from=[...aim]
          from[i]=b[axes[i]]+b[sizes[i]]/2+.36
          const h=w.aim(from,aim,0)
          if(!h?.allowed||h.id!==b.id||Math.abs(h.distance-.36)>.001) continue
          const pose={x:from[0],y:b.grid?0:b.y+b.height/2,z:from[2],yaw:i===0?Math.PI/2:0,pitch:i===1?-Math.PI/2:0}
          Object.assign(w.player,pose)
          w.advance(1)
          return {from,aim,id:b.id,n:b.grid?1:2,pose}
        }
      }
    })
    assert(probe,scene+' 找不到画面检查点')
    const shot=async()=>PNG.sync.read(await page.locator('canvas').first().screenshot()).data
    assert.equal(await page.evaluate(()=>preview.target()?.id),probe.id,scene+' 画面准星')

    const before=await shot()
    await page.evaluate(({from,aim,n,pose})=>{
      const v=preview.voxelCheck
      for(let i=0;i<n;i++) v.strike(from,aim)
      const snap=JSON.parse(JSON.stringify(v.capture()))
      v.apply(snap)
      Object.assign(preview.player,pose)
      preview.advance(1)
    },probe)
    const after=await shot()
    let pixels=0
    for(let y=235;y<485;y++) for(let x=515;x<765;x++) {
      const i=(y*1280+x)*4
      if(Math.abs(before[i]-after[i])+Math.abs(before[i+1]-after[i+1])+Math.abs(before[i+2]-after[i+2])>24) pixels++
    }
    assert(pixels>100,scene+' '+probe.id+' 读档切口像素 '+pixels)
    result.visual={...probe,pixels}
    result.ms.boot=boot
    result.backend=await page.locator('canvas').getAttribute('data-backend')
    if(scene==='corner'||scene==='sample') result.recheck=await recheck(page,scene)
    assert.deepEqual(errors,[])
    report.scenes.push(result)
    console.log(scene,result.parts,result.cells,result.hits.length,boot)
    await page.close()
  }
  await writeFile('checks/u1.json',JSON.stringify(report,null,2)+'\n')
} finally { await browser.close() }
