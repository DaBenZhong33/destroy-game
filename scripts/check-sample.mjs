import assert from 'node:assert/strict'
import {mkdir,mkdtemp} from 'node:fs/promises'
import {launch,streetPage} from './nyc/browser.mjs'
import {json} from './nyc/io.mjs'
import {city} from './nyc/sites.mjs'
import {PNG} from 'pngjs'

await mkdir('checks',{recursive:true})
const folder=await mkdtemp('checks/sample-')
const sites=json('data/nyc/sites.json')
const browser=await launch()
try {
  for(const [width,height] of [[1280,720],[390,844]]) {
    const {page,ready,press,check,name}=await streetPage(browser,{width,height,sample:false,webgl:process.argv.includes('--webgl')})
    try {
      const original=()=>page.evaluate(()=>window.preview.blueprint.parts.some(p=>p.id==='120/blade'))
      assert(await original())
      await press('#pause')
      await press('#sample-toggle')
      await ready()
      assert(!await original())
      const actual=await page.evaluate(()=>{
        const {city,parts}=window.preview.blueprint
        return {buildings:city.buildings.filter(b=>b.id.startsWith('b')),
          invalid:parts.filter(p=>/^(120|shell|decor)\//.test(p.id)).length,
          count:parts.filter(p=>p.id.startsWith('front/b')).length}
      })
      assert.equal(actual.invalid,0)
      assert.equal(actual.buildings.length,20)
      for(const site of sites) {
        const raw=city.buildings.find(b=>b.id===site.key)
        assert.deepEqual(actual.buildings.find(b=>b.id===site.id),{...raw,id:site.id})
      }
      const snap=async label=>page.screenshot({path:folder+'/'+name+'-'+label+'.png'})
      const pixels=PNG.sync.read(await snap('街口'))
      assert(new Set(pixels.data).size>180)
      await press('#pause')
      await press('#sample-guide')
      await snap('导览')
      assert.equal(await page.locator('#guide-list button').count(),24)
      assert.equal(await page.locator('#guide-panel details a').count(),7+24*2)
      assert(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      await press('#guide-back')
      await press('#resume')
      const poses=[]
      for(const {key,faces} of sites)for(const side of Object.keys(faces)) {
        const face=key+'/'+side
        await press('#sample-locator')
        await press('[data-face="'+face+'"]')
        assert(!await page.locator('dialog').isVisible(),face)
        await page.waitForFunction(()=>preview.stats().stable)
        const pose=await page.evaluate(()=>({...window.preview.player}))
        const ring=city.buildings.find(b=>b.id===key).rings[0]
        const [x,z]=ring[faces[side][0]], [a,c]=ring[faces[side].at(-1)+1]
        const dx=pose.x-(x+a)/2, dz=pose.z-(z+c)/2
        assert(Math.hypot(dx,dz)<12 && Math.hypot(dx,dz)>6,face)
        assert(Math.abs(Math.atan2(dx,dz)-pose.yaw)<1e-5,face)
        poses.push(pose)
        if(['719052/o','1158170/o','175067/r','122442/r'].includes(face))await snap(face.replace('/','-'))
      }
      assert.equal(new Set(poses.map(p=>p.x+','+p.z)).size,24)
      if(width>height)for(const axis of ['x','z']){
        await page.evaluate(axis=>{
          const x=axis==='x'?-17:-5.65,z=axis==='z'?-17:-5.65
          Object.assign(preview.player,{x,z,y:preview.ground(x,z),yaw:axis==='x'?-Math.PI/2:Math.PI,
            pitch:0,grounded:true,vy:0})
        },axis)
        await page.waitForFunction(()=>preview.stats().stable)
        await page.keyboard.down('w')
        try {
          await page.waitForFunction(axis=>preview.player[axis]>=17,axis,{timeout:20000})
        } finally {await page.keyboard.up('w')}
        // 先完成松键的四步制动，再检测停稳并切换到正交路线。
        const waitSteps = async n => page.waitForFunction(t => preview.tick >= t,
          await page.evaluate(() => preview.tick) + n)
        await waitSteps(4)
        const pose=await page.evaluate(()=>({...preview.player}))
        await waitSteps(4)
        assert.deepEqual(await page.evaluate(()=>({...preview.player})),pose,'停止后不得继续漂移')
        assert(Math.abs((axis==='x'?pose.z:pose.x)+5.65)<.01)
        console.log(name,axis,'步行通过路口 34 米')
      }
      await press('#pause')
      await press('#sample-toggle')
      await ready('orchard-1')
      assert(await original())
      check()
      console.log(name,'实楼 20 栋，24 处可达，样本部件',actual.count,'，原场景往返通过',folder)
    } finally {await page.close()}
  }
} finally {await browser.close()}
