import assert from 'node:assert/strict'
import {sampleDistrict} from '../../src/game/city/sample.ts'
import {attributes} from './attributes.mjs'
import {delta,tolerance} from './colors.mjs'
import {geometry} from './geometry.mjs'
import {json} from './io.mjs'
import {group,indices,regions} from './masks.mjs'
import {firstWall,poses} from './match.mjs'
import {matches} from './match-report.mjs'
import {photos} from './photos.mjs'
import {city} from './sites.mjs'

// 仅标注参考框跨楼界的风险。协议要求保留整个参考框，不能据此删像素或重算冻结成绩。
function referenceHits({photo,ref}) {
  if(!ref)return null
  const size=photos[photo].size, [width]=size
  const hits={}
  for(const i of indices(ref,...size)) {
    const face=firstWall(poses[photo],size,[i%width+.5,Math.floor(i/width)+.5])??'未命中'
    hits[face]=(hits[face]??0)+1
  }
  return hits
}

// 一行对应一栋实楼。以冻结名单取分母，不因缺图、未知色或转角改变栋数。
export function comparison() {
  const sites=json('data/nyc/sites.json')
  const source=geometry(city,sites,json('data/nyc/buildings.json'))
  const {city:game,plans}=sampleDistrict(city)
  const info=attributes()
  const colors=json('data/nyc/colors.json').slice(0,24)
  return source.map(({id,key,height,rings,faces})=>{
    const actual=game.buildings.find(b=>b.id===id)
    assert.equal(actual.height,height,key)
    assert.deepEqual(actual.rings,rings,key)
    const {record,fronts}=plans.get(id)
    const {address,legal,issues}=info.find(a=>a.key===key)
    assert.equal(record.floors.value,legal,key)
    const sides=faces.map(({id:side})=>{
      const face=key+'/'+side
      const runs=fronts.filter(r=>r.key===face)
      const {color:base,face:observed}=runs[0]
      const {photo,ref,color}=colors.find(c=>c.face===face)
      const region=regions.find(r=>r.face===face)
      const [,tag,u,v,match,reason]=matches.find(row=>row[0]===face)
      assert.equal(tag,photo,face)
      assert.equal(region.photo,photo,face)
      // 本轮为未修正的 NYC-009 基线。修正后须另开一轮，不能回写留验成绩。
      assert.equal(observed.color.value,color,face)
      assert(runs.every(r=>r.color===base) && (color===null || color===base),face)
      const diff=ref && color ? delta(ref,base) : null
      const status=diff!==null ? (diff<=tolerance?'范围内':'超差') : (color?'无参考':'模板')
      const rows=runs[0].rows.map((_,i)=>runs.reduce((n,r)=>n+r.rows[i],0))
      const doors=runs.reduce((n,r)=>n+r.doors,0)
      const seen=observed.rows.value?.slice(1)??Array(rows.length).fill(null)
      const [x,z]=runs[0].start, [a,c]=runs.at(-1).end
      const len=Math.hypot(a-x,c-z)
      return {face,side,photo,date:photos[photo].date,match,reason,point:[u,v],wall:region.wall,refBoxes:region.ref,
        refHits:referenceHits(region),
        group:group(face),ref,color,base,diff,status,material:observed.material.value,seen,rows,doors,
        seenDoors:observed.doors.value,seenShops:observed.shops.value,escape:observed.escape.value,
        feature:observed.rows.note,center:[(x+a)/2,(z+c)/2],normal:[(z-c)/len,(a-x)/len]}
    })
    return {id,key,address,legal,issues,height,gameHeight:actual.height,faces:sides}
  })
}

export function comparisonTable(buildings,notes) {
  assert.deepEqual(notes.map(n=>n.key),buildings.map(b=>b.key))
  const rows=buildings.map(({key,height,gameHeight,legal,faces},index)=>{
    const {assessment,minutes,views}=notes[index]
    assert.deepEqual(Object.keys(views),faces.map(f=>f.side),key)
    assert(assessment.trim() && Object.values(views).every(v=>v.trim()),key)
    assert(minutes===null || (Number.isFinite(minutes) && minutes>=0),key)
    const part=fn=>faces.map(f=>f.side+' '+fn(f)).join('<br>')
    const photo=part(f=>f.photo+' · '+f.date.slice(0,4))
    const color=part(f=>(f.ref??'无')+' → '+f.base+(f.color?'':' 模板'))
    const gaps=part(f=>f.diff===null?'不计':f.diff.toFixed(4)+(f.diff>tolerance?' 超差':''))
    return '| '+[key,photo,height.toFixed(3)+' / '+gameHeight.toFixed(3),legal,color,gaps,
      part(f=>views[f.side]),assessment,minutes??'未记录'].join(' | ')+' |'
  })
  return ['| OTI | 面 · 图 · 年 | 源高 / 游戏高（米） | 法定层 | 同图参考 → 游戏底色 | ΔEOK | 画面差异与证据缺口 | 视觉初判 | 人工分钟 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',...rows].join('\n')
}
