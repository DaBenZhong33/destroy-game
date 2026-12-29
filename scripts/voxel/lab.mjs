import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {heights,defaults} from './energy.mjs'
import {drop} from './drop.mjs'

export async function run(cells,p){
  console.log(new Set(cells.map(c=>c.material)))
  if(!process.argv.includes('--build-only')){
    for(const height of heights){
      const {impact,loss,count}=await drop(cells,p,{...defaults,height})
      console.log(height,impact.speed.toFixed(2),impact.zones,loss,count)
      assert.ok(Math.abs(impact.speed-Math.sqrt(19.62*height))<.3)
      assert.ok(loss>0)
    }
    assert.equal((await drop(cells,p,{...defaults,height:100,damage:false})).loss,0)
  }
  if(process.argv.includes('--measure'))return
  const bundle=await build({entryPoints:['scripts/voxel/panel.mjs'],bundle:true,minify:true,write:false})
  const packed=cells.map(c=>[c.x,c.y,c.z,c.color,c.material])
  await mkdir('checks',{recursive:true})
  await writeFile('checks/drop.html','<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>六层楼 · 落地实验</title><body><script>const sample='+JSON.stringify({p,packed})+';'+bundle.outputFiles[0].text+'</script>')
}
