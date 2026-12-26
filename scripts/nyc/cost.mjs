import assert from 'node:assert/strict'
import {statSync} from 'node:fs'
import {Scene,Texture} from 'three/webgpu'
import {Blocks} from '../../src/game/assets/facadeGeometry.ts'
import {sampleDistrict} from '../../src/game/city/sample.ts'
import {sampleFacade} from '../../src/game/city/sampleFacade.ts'
import {frontage} from '../../src/game/world/frontage.ts'
import {buildArchive,serialize} from './archive.mjs'
import {colorSample} from './colors.mjs'
import {json,read,write} from './io.mjs'
import {measure,regions} from './masks.mjs'
import {photos,verifyPhoto} from './photos.mjs'
import {city} from './sites.mjs'

const archive=read('data/nyc/archive.json').replaceAll('\r\n','\n')
const colors=json('data/nyc/colors.json'), masks=json('data/nyc/segments.json')
const lengths=new Map(Object.keys(photos).map(tag=>[tag,verifyPhoto(tag).length]))
const photoBytes=tags=>[...new Set(tags)].reduce((n,t)=>n+lengths.get(t),0)
const bytes={
  candidates:photoBytes(lengths.keys()), extraction:photoBytes(regions.map(r=>r.photo)),
  primary:photoBytes(regions.slice(0,24).map(r=>r.photo)), archive:Buffer.byteLength(archive),
  preview:statSync('纽约街角-预览.html').size,
}

// 只计本地生产步骤。每次都从已校验的同版照片解码，不把人工找图、标注或复核当作零成本。
function trial() {
  const start=performance.now()
  const results=measure((region,mask,img)=>({stats:mask.stats,sample:colorSample(region,mask,img)}))
  const afterPhotos=performance.now()
  const generated=serialize(buildArchive())
  const afterArchive=performance.now()
  const {city:sample,plans}=sampleDistrict(city)
  const fixed=new Blocks(),layer=frontage()
  for (const b of sample.buildings) if(plans.has(b.id)) sampleFacade(fixed,layer,b,plans.get(b.id))
  const scene=new Scene(),atlas=new Texture(),brick=new Texture()
  fixed.finish(scene,atlas,brick)
  const {fronts}=layer.finish(scene,atlas,brick)
  const finish=performance.now()
  assert.deepEqual(results.map(r=>r.stats),masks)
  assert.deepEqual(results.map(r=>r.sample),colors)
  assert.equal(generated,archive)
  assert.equal(plans.size,20)
  assert.equal(fronts.length,33387)
  return {photoMs:afterPhotos-start,archiveMs:afterArchive-afterPhotos,facadeMs:finish-afterArchive,totalMs:finish-start}
}
const runs=Array.from({length:3},trial)
const report={node:process.version,bytes,runs}
write('checks/nyc/cost.json',JSON.stringify(report,null,2))
console.log(report)
