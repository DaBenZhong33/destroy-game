import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {launch,streetPage} from './nyc/browser.mjs'
import {sampleScene,customScene} from '../src/game/city/types.ts'

const browser=await launch()
try {
  const {page,ready,press,check,name}=await streetPage(browser,{low:true,webgl:process.argv.includes('--webgl')})
  const ticks=async n=>page.waitForFunction(t=>preview.tick>=t,await page.evaluate(()=>preview.tick)+n)
  const stable=()=>page.waitForFunction(()=>preview.stats().stable)
  const message=text=>page.waitForFunction(t=>!document.querySelector('#save-backup').disabled &&
    document.querySelector('#save-message').textContent===t,text)
  const state=()=>page.evaluate(()=>{
    const box=b=>[b.id,b.material,b.x,b.y,b.z,b.width,b.height,b.depth]
    const {debris,cuts,surfaces,missing,supports}=preview
    const pieces=[...debris].map(d=>{
      if(d.body.numColliders()!==d.boxes.length)throw new Error('残骸碰撞盒数不符')
      const p=d.body.translation(),q=d.body.rotation()
      return {boxes:d.boxes.map(box),pose:[p.x,p.y,p.z,q.x,q.y,q.z,q.w]}
    })
    return {pieces,cuts:[...cuts],missing:[...missing].sort(),count:surfaces.length,
      retained:[...supports.retained].map(([id,list])=>[id,list.map(box)]),
      fixed:surfaces.filter(b=>cuts.has(b.id)||supports.retained.has(b.id)).map(box).sort()}
  })
  async function compare({pieces,...saved}) {
    const {pieces:actual,...rest}=await state()
    assert.deepEqual(rest,saved,'切口、固定余料或失托记录不符')
    assert.equal(actual.length,pieces.length)
    for(const [i,p] of pieces.entries()) {
      assert.deepEqual(actual[i].boxes,p.boxes)
      assert(actual[i].pose.every((v,j)=>Math.abs(v-p.pose[j])<.0001),'残骸位姿不符')
    }
  }
  async function reject(buffer,expected) {
    await press('#pause')
    await page.locator('#save-menu input[type=file]').setInputFiles({name:'other.json',mimeType:'application/json',buffer})
    await message('存档无效，当前进度未变。')
    await compare(expected)
    await press('#resume')
  }
  async function strike(id,kind) {
    const {target,previous}=await page.evaluate(()=>({target:preview.target(),previous:preview.lastStrike?.tick??-1}))
    assert.equal(target?.id,id,'瞄准不符')
    assert.equal(target.kind,kind)
    assert(target.allowed)
    await page.keyboard.press('KeyF')
    await page.waitForFunction(t=>preview.lastStrike?.tick>t,previous,{timeout:5000})
    const hit=await page.evaluate(()=>preview.lastStrike)
    assert.equal(hit.id,id,'落锤命中不符')
    assert.equal(hit.kind,kind)
    assert(hit.allowed)
  }
  async function aim(x,z,point) {
    await page.evaluate(({x,z,point})=>{
      const y=preview.ground(x,z),dx=x-point.x,dz=z-point.z
      Object.assign(preview.player,{x,y,z,vy:0,grounded:true,yaw:Math.atan2(dx,dz),
        pitch:Math.atan2(point.y-y-1.64,Math.hypot(dx,dz))})
    },{x,z,point})
    await ticks(25)
  }
  async function open(layout) {
    check()
    await page.evaluate(custom=>{
      const args=new URLSearchParams(location.hash.slice(1))
      if(custom)args.set('custom','')
      else args.delete('custom')
      location.hash=args.toString()
    },layout===customScene)
    await page.reload()
    await ready(layout)
  }
  async function run(layout,prefix,foreign) {
    const pristine=await state()
    assert.equal(pristine.cuts.length+pristine.pieces.length,0)
    assert(await page.locator('#save-restore').isDisabled(),'错误载入另一布局的手动档')
    const stem=await page.evaluate(key=>preview.blueprint.parts.find(b=>b.id.startsWith(key) && b.height>2),prefix)
    assert(stem,'缺少灯杆 '+prefix)
    const {x,z,id}=stem
    const face=()=>aim(x,z+1.6,{x,y:1.79,z})
    await face()
    await page.keyboard.down('KeyW')
    await ticks(45)
    await page.keyboard.up('KeyW')
    const gap=await page.evaluate(()=>preview.player.z)-z
    assert(gap>.2 && gap<.6,'完整灯杆未正确阻挡步行：'+gap)
    await face()
    await page.keyboard.press('Digit2')
    await strike(id,'fixed')
    await page.waitForFunction(id=>[...preview.debris].some(d=>d.boxes.some(b=>b.id===id)),id)
    await stable()
    const fallen=await state()
    assert(fallen.cuts.some(([key])=>key===id) && fallen.retained.some(([key])=>key===id))
    assert(fallen.fixed.some(([key])=>key===id),'灯杆底部未保留')
    assert(fallen.pieces.some(p=>p.pose[1]<1 && p.boxes.some(([key])=>key===id)),'上段没有落地')
    assert.notEqual(await page.evaluate(()=>preview.target()?.id),id,'断口仍挡住准星')
    await press('#pause')
    await press('#save-backup')
    await message('已备份当前进度')
    const download=page.waitForEvent('download')
    await press('#save-export')
    const file=await readFile(await (await download).path())
    assert.equal(JSON.parse(file.toString('utf8')).scene,layout)
    await press('#rebuild')
    await message('街区已重建')
    await compare(pristine)
    await press('#resume')
    await face()
    assert.equal(await page.evaluate(()=>preview.target()?.id),id,'重建未恢复灯杆')
    await press('#pause')
    await press('#save-restore')
    await message('已恢复进度')
    await compare(fallen)
    await page.reload()
    await ready(layout)
    await message('已恢复上次进度')
    await compare(fallen)
    if(foreign)await reject(foreign,fallen)

    // 只读实际残骸的姿态，选择最大灯杆残片侧面可站立的机位。
    const point=await page.evaluate(id=>{
      const volume=b=>b.width*b.height*b.depth
      const [{d,b}]=[...preview.debris].flatMap(d=>d.boxes.filter(b=>b.id===id).map(b=>({d,b})))
        .sort((a,b)=>volume(b.b)-volume(a.b))
      return d.center.clone().copy(b).applyMatrix4(d.matrix)
    },id)
    const loose=()=>page.evaluate(id=>[...preview.debris].flatMap(d=>d.boxes).filter(b=>b.id===id)
      .reduce((v,b)=>v+b.width*b.height*b.depth,0),id)
    for(const [dx,dz] of [[-1.35,0],[1.35,0],[0,1.35],[0,-1.35]]) {
      await aim(point.x+dx,point.z+dz,point)
      if(await page.evaluate(id=>preview.stats().stable && preview.target()?.kind==='debris' && preview.target().id===id,id))break
    }
    await stable()
    const before=await loose()
    await strike(id,'debris')
    const after=await loose()
    assert(after<before,'重开后残片未减材')
    check()
    console.log(name,layout,id,'步行止距',gap.toFixed(3),'残骸',fallen.pieces.length,
      '读档续拆',before.toFixed(5),after.toFixed(5))
    return {file,fallen}
  }
  const sample=await run(sampleScene,'prop/pole:o-:-1:1/')
  await open(customScene)
  const custom=await run(customScene,'prop/pole:o-:pin:heritage/',sample.file)
  await open(sampleScene)
  await message('已恢复上次进度')
  await compare(sample.fallen)
  await reject(custom.file,sample.fallen)
  check()
  console.log(name,'模板与定制街具实击、重建、重开续拆及双向拒档通过')
} finally {await browser.close()}
