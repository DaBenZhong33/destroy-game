import assert from 'node:assert/strict'
import {json} from './io.mjs'

export function candidates(city) {
  const choices=[]
  for (const b of city.buildings) {
    const ring=b.rings[0]
    if (!/^\d+$/.test(b.id) || ring.some(p=>p.some(v=>Math.abs(v)>=city.metadata.radius))) continue
    const sides = {o:[],r:[]}
    for (let i=0;i<ring.length-1;i++) {
      const [x,z]=ring[i], [a,c]=ring[i+1], length=Math.hypot(a-x,c-z)
      // 外环在 x/z 平面为正面积，法线沿 (dz,-dx)。同街的凹进边和短边一并登记。
      if (Math.abs(c-z)>length*.999 && (x+a)*(c-z)<0 && Math.abs(x+a)<24) sides.o.push(i)
      if (Math.abs(a-x)>length*.999 && (z+c)*(a-x)>0 && Math.abs(z+c)<24) sides.r.push(i)
    }
    const faces=Object.fromEntries(Object.entries(sides).filter(([,edges])=>edges.some(i=>{
      const [x,z]=ring[i],[a,c]=ring[i+1]
      return Math.hypot(a-x,c-z)>2.5
    })))
    if (!Object.keys(faces).length) continue
    const point = ring.reduce((p,q)=>Math.hypot(...p)<Math.hypot(...q)?p:q)
    choices.push({key:b.id,point,faces})
  }
  return choices.sort((a,b)=>Math.hypot(...a.point)-Math.hypot(...b.point) || Number(a.key)-Number(b.key))
}

export function register(city, source) {
  const keys = candidates(city).slice(0,20)
  assert.equal(keys.length,20)
  assert.equal(source.id,'5zhs-2jue')
  assert.equal(source.rows.length,keys.length)
  const bins = new Set()
  return keys.map(({key,point,faces})=>{
    const row=source.rows.find(r=>r.doitt_id===key)
    assert(row && row.feature_code==='2100' && row.the_geom.type==='MultiPolygon' && row.the_geom.coordinates.length===1,key)
    assert(/^[1-5]\d{6}$/.test(row.bin) && !row.bin.endsWith('000000') && !bins.has(row.bin),key)
    bins.add(row.bin)
    return {id:'b'+key+'-v1',key,bin:row.bin,point,faces}
  })
}

export function sitesReport(sites, city, source) {
  const rows=sites.map(({key,bin,point,faces},i)=>{
    const b=city.buildings.find(b=>b.id===key)
    const side=Object.keys(faces).map(k=>k==='o'?(point[0]<0?'Orchard 西排':'Orchard 东排'):(point[1]<0?'Rivington 北排':'Rivington 南排'))
    return '| '+[i+1,key,bin,point.join(' / '),side.join('、'),b.height].join(' | ')+' |'
  })
  return `# NYC-003 固定样本

以原始街角坐标为准。按距两条街轴中任一条小于 12 米、朝向街道、与街轴近似平行（方向分量大于 0.999）且有超过 2.5 米立面边的条件筛选。排除边界裁剪和带分片后缀的记录。按最近外环顶点到路口原点的距离取前 20 栋，距离相同按源编号排序。位置列给出该顶点的局部米数。没有使用照片筛选。

[冻结名单](../../data/nyc/sites.json)以 [OTI 建筑表](../../data/nyc/buildings.json)逐条核对。下载于 ${source.retrieved.slice(0,10)}，数据集 5zhs-2jue，每条是普通楼 2100、单面要素、独立且非占位的 BIN。街角 4 栋各有两面，合计 24 个临街面。同一地块不必然是同一栋。以下楼高来自旧快照，源表核对另见 NYC-004。

| 序 | OTI 编号 | BIN | x / z（米） | 临街方向 | 快照高（米） |
| --- | --- | --- | --- | --- | --- |
${rows.join('\n')}

原试玩通过 [district](../../src/game/city/district.ts) 将 719052 替换为 120 号两层样板，原高 16.776 米、样板高 7.75 米，外环不同。样本场景使用替换前的实楼，旧样板不计入名单。西南侧 1158170 有退界，东南侧 175067 沿 Orchard 有两处内凹，需按轮廓复核立面。

离线复核运行 \`node --test tests/nyc-sites.test.mjs\`。如需比对新数据，运行 \`node scripts/nyc/fetch-buildings.mjs\` 仅取这 20 条到 checks。后续不因影像缺失、遮挡或识别困难增删名单。\n`
}

export const city = json('src/game/city/orchard.json')
