import assert from 'node:assert/strict'
import {union} from 'polyclip-ts'
import {round,streetFrame,heightMeters} from './projection.mjs'

function area(ring) {
  return ring.slice(1).reduce((s,[x,z],i)=>s+ring[i][0]*z-ring[i][1]*x,0)/2
}

// 只改变绕向和起点。保留内孔，不以原快照的裁剪矩形截断源图形。
export function projectedRings(polygon, project) {
  const rings=polygon.map((source,i)=>{
    assert(source.length>=4)
    assert.deepEqual(source.at(-1),source[0])
    const ring=source.map(point=>{
      assert(point.length===2 && point.every(Number.isFinite))
      return project(point).map(round)
    })
    assert(area(ring)!==0)
    if ((area(ring)>0)!==(i===0)) ring.reverse()
    const body=ring.slice(0,-1)
    assert.equal(new Set(body.map(p=>p.join(','))).size,body.length)
    const j=body.reduce((min,[x,z],k)=>x<body[min][0] || (x===body[min][0] && z<body[min][1]) ? k : min,0)
    return [...body.slice(j),...body.slice(0,j+1)]
  })
  // 自交、多余的外环或错误的孔会改变并集的面数、环数或净面积。
  const clean=union(rings)
  assert(clean.length===1 && clean[0].length===rings.length)
  const net=rs=>rs.reduce((sum,r)=>sum+area(r),0)
  assert(Math.abs(net(clean[0])-net(rings))<1e-6)
  return rings
}

export function geometry(city,sites,source) {
  const frame=streetFrame(city.metadata)
  assert.equal(frame.rotationDegrees,city.metadata.rotationDegrees)
  return sites.map(site=>{
    const b=city.buildings.find(b=>b.id===site.key)
    const row=source.rows.find(row=>row.doitt_id===site.key)
    assert(row && row.bin===site.bin && row.the_geom.coordinates.length===1)
    const rings=projectedRings(row.the_geom.coordinates[0],frame.project)
    assert.deepEqual(rings,b.rings,site.key+' 轮廓变化，须复核立面边及场景版本')
    const height=heightMeters(row.height_roof)
    if (height!==null) assert.equal(height,b.height,site.key+' 楼高变化')
    const faces=Object.entries(site.faces).map(([id,edges])=>{
      let dx=0,dz=0
      for (const i of edges) {
        const [x,z]=rings[0][i], [a,c]=rings[0][i+1]
        dx+=c-z
        dz+=x-a
      }
      assert(Math.hypot(dx,dz)>0)
      return {id,edges,bearing:round(frame.bearing(dx,dz)),piece:'p1'}
    })
    return {key:site.key,id:site.id,rings,height,faces}
  })
}

export function geometryReport(city,sites,source) {
  const rows=geometry(city,sites,source).map(({key,rings,height,faces})=>{
    const row=source.rows.find(s=>s.doitt_id===key)
    const net=round(rings.reduce((s,r)=>s+area(r),0))
    return '| '+[key,rings[0].length-1,rings.length-1,net,row.height_roof??'未知',height??'未知',
      height===null?'暂停生成':'一致',faces.map(f=>f.id+' '+f.bearing+'°').join('、')].join(' | ')+' |'
  })
  return `# NYC-004 完整轮廓与离地高度

将 [20 条原始要素](../../data/nyc/buildings.json) 的每个环直接投到街轴，统一起点和绕向，逐顶点与[原快照](../../src/game/city/orchard.json)的米制值比较。下表顶点数不含重复闭合点。净面积扣除孔，方向为临街外法线真北顺时针角，o 对应 Orchard，r 对应 Rivington。

| OTI 编号 | 外环顶点 | 内孔 | 净面积（㎡） | 源离地高（英尺） | 米 | 快照核对 | 方向 |
| --- | --- | --- | --- | --- | --- | --- | --- |
${rows.join('\n')}

本批 20 栋均为完整单外环，0 个内孔，坐标与楼高按 0.001 米取整后全部一致。精度是存储粒度，不能推定测绘误差仅一毫米。楼高使用 height_roof 乘 0.3048，地面高程另列。三条人工描绘轮廓为 455579、127667、1158170，其余为摄影测量。

运行 \`node --test tests/nyc-geometry.test.mjs tests/city.test.mjs\` 复核。缺高分支与内孔使用合成用例验证。样本缺高则保留未知，禁止构建零高楼；旧快照导入仍遇缺高报错。\n`
}
