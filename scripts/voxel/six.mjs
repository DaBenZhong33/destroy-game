import {Scene,Texture} from 'three/webgpu'
import {city as source} from '../nyc/sites.mjs'
import {Blocks} from '../../src/game/assets/facadeGeometry.ts'
import {sampleDistrict} from '../../src/game/city/sample.ts'
import {sampleFacade} from '../../src/game/city/sampleFacade.ts'
import {buildSampleInteriors} from '../../src/game/interior/assembly.ts'
import {frontage} from '../../src/game/world/frontage.ts'

const {city,plans}=sampleDistrict(source)
const building=city.buildings.find(b=>b.id==='b15298-v1')
const {id}=building,layer=frontage()
sampleFacade(new Blocks(),layer,building,plans.get(id))
const {fronts}=layer.finish(new Scene(),new Texture(),new Texture())
const interior=buildSampleInteriors([building],new Map([[id,plans.get(id)]]),fronts,city.layout)

import assert from 'node:assert/strict'
import {chunkIndex} from './chunks.mjs'
import {components} from './grid.mjs'

const stress=process.argv.includes('--stress')
import {pitch} from './pitch.mjs'
const grid=new Map()
const index=(n)=>Math.round(n/pitch)
const start=performance.now(), mem=process.memoryUsage().heapUsed
const parts=[...fronts,...interior.parts.filter(p=>p.kind==='wall')]
for(const p of parts){
  const role=p.role??'partition'
  const bounds=(a,w)=>role==='window'
    ? [Math.floor((a-w/2)/pitch),Math.ceil((a+w/2)/pitch)]
    : [index(a-w/2),index(a+w/2)]
  const [x0,x1]=bounds(p.x+21,p.width),[y0,y1]=bounds(p.y,p.height),[z0,z1]=bounds(p.z+45,p.depth)
  for(let x=x0;x<x1;x++)for(let y=y0;y<y1;y++)for(let z=z0;z<z1;z++){
    const k=(x*1024+y)*1024+z
    if(!grid.has(k)||role==='column')
      grid.set(k,{x,y,z,k,anchor:y<=0,role,color:p.color,material:p.material})
  }
}
const built=performance.now()
const cut=chunkIndex(grid.values())
console.log({id,pitch,cells:grid.size,raster:built-start,build:performance.now()-built,
  heapMB:(process.memoryUsage().heapUsed-mem)/1e6})
const stages=[]
function stage(label,test){
  const removed=[]
  for(const c of grid.values())if(!c.anchor&&test(c)){
    removed.push(c)
    grid.delete(c.k)
  }
  const t=performance.now()
  const {groups,rebuilt}=cut(removed)
  const ms=performance.now()-t
  const free=groups.filter(g=>!g.anchored)
  console.log(label,removed.length,rebuilt,ms.toFixed(2),groups.length,free.length,Math.max(0,...free.map(g=>g.count)))
  assert.equal(groups.reduce((s,g)=>s+g.count,0),grid.size)
  stages.push({label,removed})
  return groups
}
const original=stage('原始结构',()=>false)
assert.ok(original.every(g=>g.anchored))
const precut=stress||process.argv.includes('--precut')
if(precut){
for(let x=-9;x<=9;x+=6)
  stage('外墙开洞',c=>Math.hypot(c.x*pitch-x,c.y*pitch-1.6)<1.35&&c.z*pitch>1)
stage('切断首层柱',c=>c.role==='column'&&c.y*pitch<3)
stage('纵向切缝',c=>c.y*pitch>2&&c.x%index(stress ? .6 : 2.4)===0)
if(stress)stage('横向切缝',c=>c.y*pitch>3&&c.y%index(3)===0)
}
const groups=stage('切断底层连接',c=>precut?c.y*pitch<2.8+0.6*Math.sin(c.x*pitch*2):c.y<index(2.8))
const full=components(grid.values())
assert.equal(groups.length,full.length)
const ref=new Map()
full.forEach((g,i)=>g.forEach(c=>ref.set(c,i)))
for(const g of groups){
  const i=ref.get(g.parts[0][0])
  assert.equal(full[i].length,g.count)
  for(const part of g.parts)for(const c of part)assert.equal(ref.get(c),i)
}
console.log('peak RSS MB',process.resourceUsage().maxRSS/1024)
import {simulate} from './fall.mjs'
if(process.argv.includes('--p2')){
  assert.ok(!precut)
  const {measure}=await import('./p2.mjs')
  await measure(groups.find(g=>!g.anchored).parts.flat(),pitch)
}else if(process.argv.includes('--lab')){
  assert.ok(!precut)
  const {run}=await import('./lab.mjs')
  await run(groups.find(g=>!g.anchored).parts.flat(),pitch)
}else if(!process.argv.includes('--fine')&&!process.argv.includes('--grid-only')){
  if(!precut)assert.equal(groups.filter(g=>!g.anchored).length,1)
  for(const damage of precut?[true]:[true,false]){
    const tracks=await simulate(groups,pitch,damage)
    if(stress)continue
    if(!precut){
      assert.ok(Math.abs(tracks.at(-1).frames.at(-1)[1]+2.8-pitch)<.05)
      assert.equal(tracks.length,damage?2:1)
      if(damage)assert.ok(tracks[1].cells.length<tracks[0].cells.length)
    }
    const {build}=await import('esbuild')
    const {mkdir,writeFile}=await import('node:fs/promises')
    const bundle=await build({entryPoints:['scripts/voxel/view.mjs'],bundle:true,minify:true,write:false})
    const pack=cells=>cells.flatMap(c=>[c.x,c.y,c.z,c.color])
    const data={pitch,damage,precut,stages:stages.map(s=>[s.label,pack(s.removed)]),
      base:pack(groups.filter(g=>g.anchored).flatMap(g=>g.parts.flat())),
      tracks:tracks.map(t=>({...t,cells:pack(t.cells)}))}
    await mkdir('checks',{recursive:true})
    const name=precut?'six-precut':damage?'six':'six-control'
    await writeFile('checks/'+name+'.html','<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>六层楼 · 破坏回放</title><body><script>const replay='+JSON.stringify(data)+';'+bundle.outputFiles[0].text+'</script>')
  }
}
