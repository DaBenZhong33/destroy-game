import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {heights,defaults} from './energy.mjs'
import {drop} from './drop.mjs'
import {gzipSync} from 'node:zlib'
import {packReplay,preset} from './replay.mjs'

export async function run(cells,p){
  let initial
  console.log(new Set(cells.map(c=>c.material)))
  if(!process.argv.includes('--build-only')){
    for(const height of heights){
      const result=await drop(cells,p,{...preset,height})
      if(height===preset.height)initial=result
      const {impact,remaining,count,top,largest,tracks,breaks}=result
      console.log(height,impact.speed.toFixed(2),remaining,count,top.toFixed(1),largest)
      assert.ok(Math.abs(impact.speed-Math.sqrt(19.62*height))<.3)
      assert.equal(remaining,cells.length)
      if(height===1)assert.equal(count,1)
      console.log('breaks',breaks.length,breaks.filter(b=>b.mutual).length)
      if(height===10){
        const panes=breaks.filter(b=>b.glass&&b.size>1&&b.size<=100)
        assert.ok(panes.some(b=>b.mutual))
        assert.ok(panes.some(b=>!b.mutual))
        console.log('glass',panes.length,'mutual',panes.filter(b=>b.mutual).length)
        const plain=await drop(cells,p,{...defaults,height,rebar:false})
        console.log('plain',plain.count,plain.largest)
        assert.ok(largest>plain.largest&&count<plain.count&&largest>cells.length*.75)
        assert.ok(breaks.some(b=>b.mutual&&b.step>impact.step))
        const control=await drop(cells,p,{...defaults,height,mutual:false})
        assert.ok(!control.breaks.some(b=>b.mutual))
        console.log('ground only',control.count,control.top)
      }
      if(height<=2.6)assert.equal(count,1)
      if(height>=50)assert.ok(top<13 && largest<cells.length*.1)
      const flight=tracks[0].frames.slice(0,impact.step)
      for(let i=1;i<flight.length;i++){
        assert.ok(flight[i][1]<=flight[i-1][1])
        assert.equal(flight[i][0],flight[0][0])
        assert.equal(flight[i][2],flight[0][2])
      }
    }
    assert.equal((await drop(cells,p,{...defaults,height:100,damage:false})).count,1)
  }
  if(process.argv.includes('--measure'))return
  const bundle=await build({entryPoints:['scripts/voxel/panel.mjs'],bundle:true,minify:true,write:false})
  initial??=await drop(cells,p,preset)
  const data=gzipSync(JSON.stringify(packReplay(cells,initial)),{level:1}).toString('base64')
  await mkdir('checks',{recursive:true})
  await writeFile('checks/drop.html','<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>六层楼 · 落地实验</title><body><script>const sample='+JSON.stringify({p,data})+';'+bundle.outputFiles[0].text+'</script>')
}
