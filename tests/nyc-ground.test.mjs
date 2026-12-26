import assert from 'node:assert/strict'
import test from 'node:test'
import {city as source} from '../scripts/nyc/sites.mjs'
import {district} from '../src/game/city/district.ts'
import {roadTiles} from '../src/game/city/road.ts'
import {sampleDistrict} from '../src/game/city/sample.ts'
import {customScene} from '../src/game/city/types.ts'
import {prepare,streetArea} from '../src/game/gameplay/walk.ts'

test('实楼地面：两种街景逐格避开 20 栋，保留门前、退界和街具路基',()=>{
  const {city,plans}=sampleDistrict(source)
  const inside=city.buildings.filter(b=>plans.has(b.id)).map(prepare)
  assert.equal(inside.length,20)
  const roads=roadTiles(city)
  assert.deepEqual(roadTiles({...city,layout:customScene}),roads)
  const {limit,roadHalf}=streetArea(city.layout), size=limit*20
  const cells=new Uint8Array(size*size)
  const index=n=>Math.round((n+limit)*10)
  for(const p of roads) {
    for(let j=index(p.z-p.depth/2);j<index(p.z+p.depth/2);j++)
      for(let i=index(p.x-p.width/2);i<index(p.x+p.width/2);i++) cells[j*size+i]++
  }
  for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
    const x=(i+.5)/10-limit,z=(j+.5)/10-limit
    const paved=Math.min(Math.abs(x),Math.abs(z))<roadHalf && !inside.some(hit=>hit(x,z,0))
    if(cells[j*size+i]!==Number(paved)) assert.fail('道路覆盖错误 '+[x,z])
  }
})

test('原街角：120 号独立地坪与门槛不变，其他楼仍铺原有路面',()=>{
  const roads=roadTiles(district(source))
  const paved=(x,z)=>roads.some(p=>Math.abs(p.x-x)<=p.width/2 && Math.abs(p.z-z)<=p.depth/2)
  assert(!paved(-8.05,8.05))
  assert(paved(-8.05,6.95))
  assert(paved(8.05,8.05))
})
