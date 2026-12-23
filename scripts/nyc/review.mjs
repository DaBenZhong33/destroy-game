import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync,readFileSync} from 'node:fs'
import {ArrowLeft,ArrowRight,Download} from 'lucide'
import {comparison,comparisonTable} from './comparison.mjs'
import {json,read,write} from './io.mjs'
import {photoFile,photos,verifyPhoto} from './photos.mjs'

const buildings=comparison(),notes=json('data/nyc/review.json')
const table=comparisonTable(buildings,notes)
const manifest=json('checks/nyc/views/manifest.json')
const digest=path=>createHash('sha256').update(readFileSync(path)).digest('hex')
assert.equal(manifest.previewSha256,digest('纽约街角-预览.html'),'预览已变，请重新拍摄')
const shots=new Map(manifest.shots.map(s=>[s.name,s]))
const frames=buildings.flatMap(({faces,...b},i)=>faces.map(f=>({
  ...b,...f,assessment:notes[i].assessment,view:notes[i].views[f.side],
})))
const tags=[...new Set(frames.map(f=>f.photo))]
for(const name of [...frames.map(f=>f.face.replace('/','-')),...tags,'1158170-top']) {
  assert.equal(digest('checks/nyc/views/'+name+'.png'),shots.get(name)?.sha256,name+' 画面已变')
}
const credits={}
for(const tag of tags) {
  const {page,author,title,size,license}=photos[tag]
  const local=existsSync(photoFile(tag))
  if(local)verifyPhoto(tag)
  credits[tag]={page,author,title,size,license,local}
}

const data={frames,credits,distance:manifest.distance,layout:manifest.state.layout,preview:manifest.previewSha256,
  icons:{prev:ArrowLeft,next:ArrowRight,export:Download}}
const html=read('scripts/nyc/review.html').replace('/*DATA*/',()=>JSON.stringify(data).replaceAll('<','\\u003c'))
write('checks/nyc/review.html',html)
write('checks/nyc/comparison.md',table)
console.log('checks/nyc/review.html',buildings.length,'栋',frames.length,'面，本地原图',
  Object.values(credits).filter(c=>c.local).length,'/',tags.length)
