import assert from 'node:assert/strict'
import test from 'node:test'
import {photos,coverage,coverageReport,verifyPhoto} from '../scripts/nyc/photos.mjs'
import {read,json} from '../scripts/nyc/io.mjs'

test('临街影像：固定楼面逐一登记，未知位置和方向保留为空，照片有出处和许可',()=>{
  const faces=json('data/nyc/sites.json').flatMap(b=>Object.keys(b.faces).map(side=>b.key+'/'+side))
  assert.deepEqual(coverage.map(row=>row[0]),faces)
  for (const [,tags,note] of coverage) {
    assert(note && tags && [...tags].every(tag=>Object.hasOwn(photos,tag)))
  }
  for (const p of Object.values(photos)) {
    assert(p.title && p.author && p.date && p.id && p.page.startsWith('https://'))
    assert(/^https:\/\/creativecommons.org\/licenses\/by(-sa)?\/[234]\.0\/$/.test(p.license))
    assert(p.lonLat===null || p.lonLat.length===2 && p.lonLat.every(Number.isFinite))
    assert(p.heading===null || p.heading>=0 && p.heading<360)
    assert(/^[a-f0-9]{64}$/.test(p.sha256))
  }
  assert.equal(coverageReport(),read('docs/nyc/coverage.md').replaceAll('\r\n','\n'))
  assert.throws(()=>verifyPhoto('A',new Uint8Array(4)))
})
