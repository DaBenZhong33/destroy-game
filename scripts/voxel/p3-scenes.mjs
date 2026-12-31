import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'
import {sampleScene,walkupScene,customScene} from '../../src/game/city/types.ts'

const browser=await chromium.launch({channel:'chrome'})
const file=pathToFileURL('纽约街角-预览.html').href+'#low&webgl&check'
const results=[]
await mkdir('checks',{recursive:true})
try{
  for(const [scene,layout] of [['corner','orchard-1'],['sample',sampleScene],['sample&custom',customScene],
    ['sample&walkup=2',walkupScene],['tower','workshop'],['portal','workshop']]){
    const page=await browser.newPage({offline:true,viewport:{width:1280,height:720}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    const worker=async layout=>{
      await page.locator('canvas[data-layout="'+layout+'"][data-ready=true]').waitFor({timeout:90000})
      assert.equal(await page.locator('canvas').getAttribute('data-physics'),'worker')
      await page.waitForFunction(()=>preview.tick>4)
    }
    const ticks=async n=>page.waitForFunction(t=>preview.tick>=t,await page.evaluate(()=>preview.tick)+n)
    const model=layout==='workshop'
    if (model) {
      await page.goto(file)
      await worker('orchard-1')
      await page.click('#pause')
      await page.click('#model-import')
      if(scene==='tower')await page.click('#model-example')
      else await page.locator('#model-file').setInputFiles('examples/portal.obj')
      await page.click('#model-start')
    }else await page.goto(file+'&'+scene)
    await worker(layout)
    if(scene!=='tower')await page.evaluate(scene=>{
      const pose=scene==='portal'?{x:-1.6,y:0,z:2.5,yaw:0}:
        scene==='corner'?{x:-6.25,y:.15,z:8.6,yaw:Math.PI/2}:{x:-6.55,y:.15,z:7.835,yaw:Math.PI/2}
      Object.assign(preview.player,{...pose,pitch:0,grounded:true,vy:0})
    },scene)
    await ticks(45)
    const volume=id=>page.evaluate(id=>{
      let v=0
      const add=b=>{if(b.id===id)v+=b.width*b.height*b.depth}
      preview.surfaces.forEach(add)
      for(const d of preview.debris)d.boxes.forEach(add)
      return v
    },id)
    const target=await page.evaluate(()=>preview.target(1))
    assert(target?.allowed && target.kind==='fixed',scene+' 无可破坏目标 '+JSON.stringify(target))
    if(!model)assert.equal(target.id,scene==='corner'?'shell/east/pane/0':'front/b719052-v1/o/331')
    const before=await volume(target.id)
    await page.keyboard.press('Digit2')
    await page.keyboard.press('KeyF')
    await page.waitForFunction(()=>preview.lastStrike && preview.stats().voxels>0)
    const hit=await page.evaluate(()=>preview.lastStrike)
    assert.equal(hit.id,target.id,scene+' 落锤与瞄准不一致')
    const after=await volume(target.id)
    assert(before>after && after>=0,scene+' 没有实际减材')
    const stats=await page.evaluate(()=>({cuts:preview.cuts.size,missing:preview.missing.size,bodies:preview.stats().bodies}))
    await page.keyboard.press('KeyR')
    await ticks(20)
    assert(Math.abs(await volume(target.id)-before)<1e-9,scene+' 重建后材料不一致')
    assert(await page.evaluate(()=>!preview.cuts.size && !preview.stats().voxels &&
      !preview.missing.size && !preview.debris.size &&
      !Object.hasOwn(preview,'lastStrike') && !Object.hasOwn(preview,'lastSwing')))
    assert.deepEqual(errors,[])
    const result={scene,layout,id:hit.id,before,after,...stats}
    console.log(JSON.stringify(result))
    results.push(result)
    await page.close()
  }
  await writeFile('checks/p3-scenes.json',JSON.stringify(results,null,2)+'\n')
}finally{await browser.close()}
