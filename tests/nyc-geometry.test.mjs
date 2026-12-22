import test from 'node:test'
import assert from 'node:assert/strict'
import {json,read} from '../scripts/nyc/io.mjs'
import {city} from '../scripts/nyc/sites.mjs'
import {projectedRings,geometry,geometryReport} from '../scripts/nyc/geometry.mjs'
import {streetFrame,heightMeters} from '../scripts/nyc/projection.mjs'

const sites=json('data/nyc/sites.json'), source=json('data/nyc/buildings.json')
test('完整轮廓：外环、孔与高度逐栋比对，无裁剪；真北方向和街轴可逆',()=>{
  const frame=streetFrame(city.metadata)
  assert(Math.abs(frame.project(city.metadata.east)[1])<1e-9)
  assert(Math.abs(frame.bearing(1,0)-111.706)<.001)
  for (const b of geometry(city,sites,source)) {
    assert(b.height>0 && b.rings.length===1)
    for (const p of b.rings[0]) {
      const [x,z]=frame.project(frame.unproject(p))
      assert(Math.hypot(x-p[0],z-p[1])<1e-6)
    }
  }
  assert.equal(geometryReport(city,sites,source),read('docs/nyc/geometry.md').replaceAll('\r\n','\n'))
})

test('完整轮廓：内孔反向且未丢失，开口和外置孔报错',()=>{
  const shell=[[0,0],[0,4],[4,4],[4,0],[0,0]], hole=[[1,1],[2,1],[2,2],[1,1]]
  assert.deepEqual(projectedRings([shell,hole],p=>p),[shell.toReversed(),hole.toReversed()])
  assert.throws(()=>projectedRings([shell.slice(0,-1)],p=>p))
  assert.throws(()=>projectedRings([shell,hole.map(([x,z])=>[x+5,z])],p=>p))
})

test('离地楼高：零、缺失和无效值不生成零高楼，地面高程不参与扣减',()=>{
  for (const v of [0,null,'','0','-1','NaN','Infinity',undefined,true]) assert.equal(heightMeters(v),null)
  assert.equal(heightMeters('55.04'),16.776)
  const copy=structuredClone(source)
  delete copy.rows[0].height_roof
  assert.equal(geometry(city,sites,copy).find(b=>b.key===copy.rows[0].doitt_id).height,null)
  copy.rows[0].height_roof='500'
  assert.throws(()=>geometry(city,sites,copy))
})
