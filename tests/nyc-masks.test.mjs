import test from 'node:test'
import assert from 'node:assert/strict'
import {regions,indices,segment,maskReport,exclusions} from '../scripts/nyc/masks.mjs'
import {matches} from '../scripts/nyc/match-report.mjs'
import {photos} from '../scripts/nyc/photos.mjs'
import {read,json} from '../scripts/nyc/io.mjs'

test('主墙掩膜：主视角与逐面记录一致，遮挡、参考和失效像素不重复计数',()=>{
  const stats=json('data/nyc/segments.json')
  assert.equal(regions.length,stats.length)
  assert.equal(maskReport(stats),read('docs/nyc/segments.md').replaceAll('\r\n','\n'))
  for(const [i,s] of stats.entries()){
    const r=regions[i],size=photos[r.photo].size
    if(i<24) {
      assert.deepEqual(matches[i].slice(0,2),[r.face,r.photo])
      if(matches[i][4]!=='可辨') assert.equal(s.usable,0)
    }
    assert.equal(indices(r.wall,...size).size,s.total)
    assert.equal(indices(r.ref,...size).size,s.reference)
    assert.equal(s.total,s.excluded+s.wrong+s.clipped+s.edges+s.usable)
  }
  for(const [tag,,...box] of exclusions)indices([box],...photos[tag].size)
  assert.throws(()=>indices([[0,0,4,5]],3,5))
})

test('主墙掩膜：重叠框去重，窗格、参考区与极暗像素不泄露',()=>{
  const width=960,height=720,data=new Uint8Array(width*height*4).fill(130)
  const r={photo:'A',face:'719052/o',wall:[[574,311,72,12],[574,311,72,12]],ref:[[580,311,8,12]]}
  const dark=315*width+605
  data.fill(5,dark*4,dark*4+4)
  const {kept,reference,stats}=segment(r,{width,height,data})
  assert(kept.length && stats.excluded>reference.length && stats.total===72*12)
  assert(!kept.includes(dark))
  assert(!kept.some(i=>i%width>=635 || reference.includes(i)))
})
