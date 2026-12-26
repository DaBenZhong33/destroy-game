import assert from 'node:assert/strict'
import {json} from './io.mjs'
import {city} from './sites.mjs'
import {datum,unknown,validateArchive} from './contract.mjs'
import {geometry} from './geometry.mjs'
import {attributes} from './attributes.mjs'
import {features,checkFeatures} from './features.mjs'
import {materials,checkMaterials} from './materials.mjs'
import {delta,tolerance} from './colors.mjs'
import {regions} from './masks.mjs'

import {sampleScene as scene} from '../../src/game/city/types.ts'
export {scene}
const file=name=>'data/nyc/'+name+'.json'
const table=(name,version)=>({ref:file(name),version})
function official(name) {
  const {id,retrieved}=json(file(name))
  return table(name,id+' / '+retrieved)
}

const colors=json(file('colors'))
function evidence(value,source,confidence,photos,note) {
  return value===null ? unknown(note) : {...datum(value,source,confidence,'image'),photos,note}
}

function observations(face) {
  const m=materials.find(r=>r.face===face), f=features.find(r=>r.face===face)
  const index=regions.findIndex(r=>r.face===face)
  const {color,photo,ref}=colors[index]
  assert.equal(photo,regions[index].photo)
  assert.equal(colors[index].face,face)
  const comparable=ref && color && delta(ref,color)<=tolerance
  const part=key=>evidence(f[key],'features','low',f.photos,f.note)
  return {
    color:evidence(color,'colors',comparable?'medium':'low',photo,regions[index].note),
    material:evidence(m.material,'materials',m.confidence,m.photos,m.note),
    rows:part('rows'),doors:part('doors'),shops:part('shops'),escape:part('escape')
  }
}

// 修正须绑定实楼、面号和原值。数据源换版时宁可报错，也不丢弃旧意见或默套到新楼。
export function corrected(input,patch) {
  assert.equal(patch.scene,input.scene)
  assert(Array.isArray(patch.changes))
  const archive=structuredClone(input)
  const used=new Set()
  for(const {building,face,field,expected,value,ref,reason,confidence} of patch.changes) {
    const b=archive.buildings.find(b=>b.id===building)
    const f=b?.faces.find(f=>f.id===face)
    const id=[building,face,field].join('/')
    assert(f && ['color','material','rows','doors','shops','escape'].includes(field),id)
    assert(!used.has(id) && !f[field].previous,'重复修正 '+id)
    used.add(id)
    assert.deepEqual(f[field].value,expected,'原值已改变 '+id)
    assert(typeof reason==='string' && reason.trim() && typeof ref==='string' && ref.trim(),id)
    if(value===null) {
      assert(confidence==='none' && expected!==null,id)
      f[field]={...unknown(reason),review:{method:'manual',source:'corrections',ref},previous:f[field]}
    } else {
      if(field==='rows') assert.equal(value?.length,b.floors.value,id)
      f[field]={...datum(value,'corrections',confidence,'manual'),ref,note:reason,previous:f[field]}
    }
  }
  validateArchive(archive)
  return archive
}

export function buildArchive(patch=json(file('corrections'))) {
  checkMaterials(materials)
  checkFeatures(features)
  const source=json(file('buildings')), sites=json(file('sites'))
  const records=attributes()
  const sources={oti:official('buildings'),hpd:official('hpd'),pluto:official('pluto'),
    sites:table('sites',scene),photos:table('photos','NYC-006/1'),colors:table('colors','NYC-009/1'),
    materials:table('materials','NYC-010/1'),features:table('features','NYC-011/1'),corrections:table('corrections',scene)}
  const buildings=geometry(city,sites,source).map(({id,key,height,faces})=>{
    const {bin,address,year,floors}=records.find(a=>a.key===key)
    assert(height>0 && Number.isSafeInteger(floors.value),id+' 缺少可建模楼高或层数')
    return {id,bin,address,pieces:[{id:'p1',source:'oti',key,polygon:0}],
      height:datum(height,'oti','high'),year,floors,
      faces:faces.map(f=>({...f,...observations(key+'/'+f.id)}))}
  })
  const raw={schema:1,scene,sources,buildings}
  validateArchive(raw)
  return corrected(raw,patch)
}

export function serialize(archive) {
  const {buildings,...head}=archive
  const rows=buildings.map(({faces,...b})=>JSON.stringify(b).slice(0,-1)+',"faces":[\n  '+
    faces.map(f=>JSON.stringify(f)).join(',\n  ')+'\n]}')
  return JSON.stringify(head,null,2).trimEnd().slice(0,-2)+',\n"buildings":[\n'+rows.join(',\n')+'\n]}\n'
}
