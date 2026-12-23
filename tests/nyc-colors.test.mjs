import test from 'node:test'
import assert from 'node:assert/strict'
import {lab,delta,medianColor,colorSample,summary,colorReport} from '../scripts/nyc/colors.mjs'
import {group,regions,minPixels} from '../scripts/nyc/masks.mjs'
import {read,json} from '../scripts/nyc/io.mjs'

test('主墙色：独立通道中位数，奇偶个数和最小面积',()=>{
  const data=Uint8Array.of(0,128,255,255,1,4,32,0,16,0,5,255)
  assert.equal(medianColor(data,[]),null)
  assert.equal(medianColor(data,[0,2]),'#084082')
  assert.equal(medianColor(data,[0,1,2]),'#010420')
  const sample=n=>colorSample({}, {kept:Array(n).fill(0),reference:[2]}, {data})
  assert.equal(sample(minPixels-1).color,null)
  assert.equal(sample(minPixels).color,'#0080ff')
  assert.equal(sample(0).ref,'#100005')
})

test('主墙色：Oklab 基色与无参考时的统计',()=>{
  assert.deepEqual(lab('#000000'),[0,0,0])
  assert(Math.abs(delta('#ffffff','#000000')-1)<1e-6)
  const red=lab('#ff0000')
  ;[.627955,.224863,.125846].forEach((v,i)=>assert(Math.abs(red[i]-v)<1e-6))
  assert.deepEqual(summary([{color:'#222222'},{ref:'#111111'}]),[0,0,'—','—','—'])
  assert.deepEqual(summary([{color:'#222222',ref:'#222222'},{color:'#ffffff',ref:'#000000'}]),[2,1,'0.0000','1.0000','1.0000'])
})

test('主墙色：逐面与冻结掩膜一致，复拍不计入留验',()=>{
  const colors=json('data/nyc/colors.json'),stats=json('data/nyc/segments.json')
  assert.equal(colors.length,regions.length)
  for(const [i,{face,photo,light,color,ref}] of colors.entries()) {
    assert.deepEqual([face,photo,light],[regions[i].face,regions[i].photo,regions[i].light])
    assert.equal(!!color,stats[i].usable>=minPixels)
    assert.equal(!!ref,stats[i].reference>0)
    for(const hex of [color,ref])if(hex)assert.match(hex,/^#[a-f0-9]{6}$/)
  }
  const result=g=>summary(colors.slice(0,24).filter(s=>group(s.face)===g))
  assert.deepEqual(result('校准'),[4,4,'0.0228','0.0394','0.0394'])
  assert.deepEqual(result('留验'),[10,5,'0.0390','0.2448','0.2515'])
  assert.equal(colorReport(colors),read('docs/nyc/colors.md').replaceAll('\r\n','\n'))
})
