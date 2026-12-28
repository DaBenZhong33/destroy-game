import test from 'node:test'
import assert from 'node:assert/strict'
import {triptych,pixelPitch} from '../src/game/interior/triptych.ts'
import {carve} from '../src/game/destruction/fracture.ts'

// 从真实实体回读像素，检查色块合并和切割都没有越界、重叠或错位。
function pixels(panel,boxes) {
  const horizontal=panel.width>panel.depth
  const axis=horizontal?'x':'z', size=horizontal?'width':'depth'
  const grid=n=>{
    const v=n/pixelPitch
    assert(Math.abs(v-Math.round(v))<1e-6)
    return Math.round(v)
  }
  const w=grid(panel[size]), h=grid(panel.height)
  const result=new Map()
  for(const b of boxes) {
    assert.equal(b.id,panel.id)
    assert.equal(b.material,'wood')
    assert.equal(b[horizontal?'z':'x'],panel[horizontal?'z':'x'])
    assert.equal(b[horizontal?'depth':'width'],.01)
    const x=grid(b[axis]-panel[axis]+(panel[size]-b[size])/2)
    const y=grid(b.y-panel.y+(panel.height-b.height)/2)
    const span=grid(b[size]), rows=grid(b.height)
    assert(x>=0&&y>=0&&x+span<=w&&y+rows<=h)
    for(let i=x;i<x+span;i++) for(let j=y;j<y+rows;j++) {
      const key=i+j*w
      assert(!result.has(key))
      result.set(key,b.color)
    }
  }
  return result
}

test('像素三联画：两种墙向的实体彩格完整一致，画框取装修色',()=>{
  const a=triptych('a',-13,4,6,true,0x887744)
  const b=triptych('b',-13,4,6,false,0x887744)
  for(const [i,p] of a.entries()) {
    const image=pixels(p,carve(p,[]))
    assert.equal(image.size,17*(i===1?37:27))
    assert.equal(image.get(0),0x887744)
    assert(new Set(image.values()).size>=9)
    assert.deepEqual(image,pixels(b[i],b[i].profile))
    assert(p.profile.length<image.size/4)
  }
})

test('像素三联画：跨色凿穿、续凿不补洞，剩余格保持原色且可重建',()=>{
  for(const horizontal of [true,false]) {
    const p=triptych('room',1,2,3,horizontal,0x332211)[1]
    const before=pixels(p,p.profile)
    let boxes=p.profile, last=before
    for(const dy of [.1,-.08]) {
      const cut={x:p.x,y:p.y+dy,z:p.z,radius:.06}
      boxes=carve(p,[cut],pixelPitch,undefined,boxes)
      const next=pixels(p,boxes)
      assert(next.size<last.size && next.size>before.size*.8)
      assert(!next.has(8+17*(18+Math.round(dy/pixelPitch))))
      for(const [key,color] of next) assert.equal(color,last.get(key))
      last=next
    }
    assert.deepEqual(pixels(p,carve(p,[])),before)
  }
})
