import test from 'node:test'
import assert from 'node:assert/strict'
import {predict,firstWall} from '../scripts/nyc/match.mjs'
import {matches,matchReport} from '../scripts/nyc/match-report.mjs'
import {photos,coverage} from '../scripts/nyc/photos.mjs'
import {read} from '../scripts/nyc/io.mjs'

test('路口射线：近楼挡住远楼，仰视可越过低楼，横向转角不串面',()=>{
  assert.equal(firstWall([0,10,-90,0,60],[100,100],[50,50]),'719052/o')
  assert.equal(firstWall([-12,0,180,0,60],[100,100],[50,50]),'719052/r')
  assert.equal(firstWall([0,10,-90,85,60],[100,100],[50,50]),null)
  assert.equal(predict('B',[337,349]).hit,'1158170/背面')
})

test('照片匹配：固定面不丢失，误配和无法判定不得混入可辨分母',()=>{
  assert.deepEqual(matches.slice(0,24).map(m=>m[0]),coverage.map(c=>c[0]))
  for(const [face,tag,x,y,status] of matches) {
    const p=photos[tag]
    assert(x>=0 && x<p.size[0] && y>=0 && y<p.size[1])
    if(status==='可辨') assert.equal(predict(tag,[x,y]).hit,face)
  }
  assert.deepEqual(['可辨','误配','存疑'].map(s=>matches.filter(m=>m[4]===s).length),[21,3,5])
  assert.equal(matchReport(),read('docs/nyc/matching.md').replaceAll('\r\n','\n'))
})
