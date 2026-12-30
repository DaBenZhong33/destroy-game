import assert from 'node:assert/strict'
import test from 'node:test'
import {Box3,Matrix4,Quaternion,Vector3} from 'three'
import {drop} from '../scripts/voxel/drop.mjs'
import {defaults} from '../scripts/voxel/energy.mjs'
import {components} from '../scripts/voxel/grid.mjs'
import {anvil,bendMetal,sampleMetalBeam} from '../scripts/voxel/metal.mjs'
import {pitch as p} from '../scripts/voxel/pitch.mjs'

function checkCells(cells,result){
  for(const groups of [result.parts,result.segments.map(s=>s.cells)]){
    const all=groups.flat()
    assert.equal(all.length,cells.length)
    assert.equal(new Set(all).size,cells.length)
    assert.ok(cells.every(c=>all.includes(c)))
    for(const group of groups)assert.equal(components(group).length,1)
  }
}

test('金属梁和支点保留米制尺寸，只接受 10 厘米网格',()=>{
  const cells=sampleMetalBeam()
  assert.equal(p,.1)
  assert.equal(cells.length,48*4*4)
  const bounds=new Box3().setFromPoints(cells.map(({x,y,z})=>new Vector3(x,y,z)))
  assert.deepEqual(bounds.min.toArray(),[-24,0,-2])
  assert.deepEqual(bounds.max.toArray(),[23,3,1])
  assert.deepEqual(anvil(p),{height:1.6,depth:.8,profile:[[-.4,0],[.4,0],[.4,1],[0,1.6],[-.4,1]]})
  assert.throws(()=>anvil(.2),RangeError)
  assert.throws(()=>bendMetal(cells,.2,{speed:0}),RangeError)
})

test('金属梁沿统一网格排布，弹性范围内卸载后保持直线',()=>{
  const cells=sampleMetalBeam()
  assert.ok(cells.every(c=>c.material==='metal'&&c.role==='beam'&&c.grain==='x'))
  for(const speed of [0,5,9]){
    const result=bendMetal(cells,p,{speed})
    assert.equal(result.yielded,false)
    assert.equal(result.broken,false)
    assert.equal(result.angle,0)
    assert.equal(result.segments.length,1)
    assert.equal(result.segments[0].angle,0)
    checkCells(cells,result)
  }
})

test('金属梁塑性弯折保留一个整体，偏心撞击时两段共用撞击侧格面边缘',()=>{
  const cells=sampleMetalBeam()
  const original=structuredClone(cells)
  for(const y of [0,.4]){
    const result=bendMetal(cells,p,{speed:15,x:.37,y})
    assert.equal(result.yielded,true)
    assert.equal(result.broken,false)
    assert.equal(result.parts.length,1)
    assert.equal(result.segments.length,2)
    assert.ok(result.angle>0&&result.angle<bendMetal(cells,p,{speed:20}).angle)
    const [a,b]=result.segments
    assert.equal(Math.abs(a.angle-b.angle),result.angle)
    assert.equal(a.angle>0,y===0)
    for(const {pivot,angle,offset} of result.segments){
      assert.deepEqual(pivot,{x:.4,y,z:0})
      const c=Math.cos(angle),s=Math.sin(angle)
      assert.ok(Math.abs(c*pivot.x-s*y+offset.x-pivot.x)<1e-10)
      assert.ok(Math.abs(s*pivot.x+c*y+offset.y-y)<1e-10)
    }
    checkCells(cells,result)
    assert.deepEqual(cells,original)
  }
})

test('金属梁达到断裂速度才分离，极端撞击也保留全部格子并限制弯角',()=>{
  const cells=sampleMetalBeam()
  const rule={threshold:12,breakThreshold:30,maxAngle:.6}
  assert.equal(bendMetal(cells,p,{speed:29},rule).broken,false)
  for(const speed of [30,1000])for(const x of [-2.4,0,2.4]){
    const result=bendMetal(cells,p,{speed,x},rule)
    assert.equal(result.broken,true)
    assert.equal(result.angle,rule.maxAngle)
    assert.equal(result.parts.length,2)
    assert.deepEqual(result.parts,result.segments.map(s=>s.cells))
    checkCells(cells,result)
  }
})

const simulate=(cells,height,opts={})=>drop(cells,p,{...defaults,kind:'metal',height,...opts})

test('金属梁低落差保持直线，中落差只弯折，独立阈值和损伤开关生效',async()=>{
  const cells=sampleMetalBeam()
  for(const [height,opts,yielded] of [
    [1,{},false],[10,{},true],[10,{metalYield:18},false],
    [50,{metalBreak:40},true],[50,{damage:false},false]
  ]){
    const r=await simulate(cells,height,opts)
    assert.ok(Math.abs(r.impact.speed-Math.sqrt(2*9.81*height))<.2)
    assert.equal(r.metal.angle>0,yielded)
    if(height===10&&yielded)assert.ok(Math.abs(r.metal.angle*180/Math.PI-20.1)<.1)
    assert.equal(r.count,1)
    assert.equal(r.breaks.length,0)
    assert.equal(r.remaining,cells.length)
  }
})

test('金属梁高处断开后逐帧保留全部 768 格，两段滑落并停稳',async()=>{
  const cells=sampleMetalBeam()
  const {tracks,breaks,duration,impact,count}=await simulate(cells,50)
  assert.equal(count,2)
  assert.equal(breaks.length,1)
  assert.ok(breaks[0].step>impact.step)
  for(let i=0;i<duration;i++){
    const live=tracks.filter(t=>t.frames[i-t.step])
    assert.equal(live.length,i<breaks[0].step?1:2)
    const all=live.flatMap(t=>t.cells)
    assert.equal(all.length,768)
    const assigned=new Set(all)
    assert.ok(cells.every(c=>assigned.has(c)))
  }
  for(const {cells,frames} of tracks.filter(t=>t.step===breaks[0].step)){
    assert.equal(cells.length,384)
    // 用梁段的完整外包盒计入旋转后的角点，不能只查质心高度。
    const box=new Box3().setFromPoints(cells.map(({x,y,z})=>
      new Vector3(x+.5,y+.5,z+.5).multiplyScalar(p))).expandByScalar(p/2)
    const bounds=frames.map(f=>box.clone().applyMatrix4(new Matrix4()
      .makeRotationFromQuaternion(new Quaternion().fromArray(f,3)).setPosition(new Vector3().fromArray(f))))
    assert.ok(bounds.every(b=>b.min.y>-.01))
    const last=bounds.at(-1)
    assert.ok(Math.abs(last.min.y)<.01&&last.max.y<.4+.01)
    assert.ok(cells[0].x<0?last.max.x<-.2:last.min.x>.2)
    for(const b of bounds.slice(-30)){
      assert.ok(b.min.distanceTo(last.min)<.005&&b.max.distanceTo(last.max)<.005)
    }
  }
})
