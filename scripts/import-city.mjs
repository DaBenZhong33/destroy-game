import { mkdir, writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { intersection } from 'polyclip-ts'

const radius = 100
const bounds = [[[-radius, -radius], [radius, -radius], [radius, radius], [-radius, radius], [-radius, -radius]]]
const datasets = { centerline: 'inkn-q76z', buildings: '5zhs-2jue', sidewalks: '52n9-sdep', curbs: '5xvt-8cbk' }
const area = "POLYGON ((-73.99094 40.71896, -73.98725 40.71896, -73.98725 40.72170, -73.99094 40.72170, -73.99094 40.71896))"
const round = value => Math.round(value * 1000) / 1000
const same = (a, b) => a[0] === b[0] && a[1] === b[1]

async function readLayer([name, id]) {
  const params = new URLSearchParams({ $where: `intersects(the_geom, '${area}')`, $limit: '5000' })
  let response
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await wait(1000 * 2 ** attempt)
    response = await fetch(`https://data.cityofnewyork.us/resource/${id}.json?${params}`, {
      signal: AbortSignal.timeout(45000)
    })
    if (response.status < 500 && response.status !== 429) break
    await response.body?.cancel()
  }
  if (!response.ok) throw new Error(`${id}: HTTP ${response.status}`)
  const rows = await response.json()
  if (!Array.isArray(rows) || !rows.length || rows.length >= 5000) throw new Error(`${id} 返回的记录不完整`)
  return [name, rows]
}

const layers = Object.fromEntries(await Promise.all(Object.entries(datasets).map(readLayer)))
const road = (name, id) => layers.centerline.find(row => row.street_name === name && row.physicalid === id)
  .the_geom.coordinates[0]
const [origin, east] = road('RIVINGTON', '16713')
if (!same(origin, road('ORCHARD', '16753')[0]) || east[0] <= origin[0]) {
  throw new Error('路口中心线已变化，需核对原点及朝向')
}

// 用 WGS84 椭球在街口的曲率半径换算局部距离，再旋转到 Rivington 街轴。
const radian = Math.PI / 180
const lat0 = origin[1] * radian
const e2 = 6.69437999014e-3
const w = 1 - e2 * Math.sin(lat0) ** 2
const lonScale = radian * 6378137 * Math.cos(lat0) / Math.sqrt(w)
const latScale = radian * 6378137 * (1 - e2) / w ** 1.5
const angle = Math.atan2((origin[1] - east[1]) * latScale, (east[0] - origin[0]) * lonScale)
const c = Math.cos(angle)
const s = Math.sin(angle)
function project([lon, lat]) {
  const x = (lon - origin[0]) * lonScale
  const z = (origin[1] - lat) * latScale
  return [x * c + z * s, z * c - x * s]
}

// 路缘是开放线，逐段求矩形中的参数区间，不能沿裁剪边界连成面。
function clipLine(line) {
  const result = []
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i]
    let start = 0, end = 1
    for (const k of [0, 1]) {
      const delta = b[k] - a[k]
      if (delta === 0) {
        if (Math.abs(a[k]) > radius) end = -1
        continue
      }
      const lo = (-radius - a[k]) / delta, hi = (radius - a[k]) / delta
      start = Math.max(start, Math.min(lo, hi))
      end = Math.min(end, Math.max(lo, hi))
    }
    if (start >= end) continue
    const at = t => a.map((v, k) => round(v + (b[k] - v) * t))
    const p = at(start), q = at(end)
    if (same(p, q)) continue
    const last = result.at(-1)
    if (last && same(last.at(-1), p)) last.push(q)
    else result.push([p, q])
  }
  return result
}

function parts(name) {
  const features = layers[name].flatMap(row => {
    const id = row.doitt_id ?? row.source_id?.replace(/\.0$/, '')
    if (!id) throw new Error(`${name} 缺少源编号`)
    const { type, coordinates } = row.the_geom
    if (name === 'curbs' && type === 'MultiLineString') {
      return coordinates.flatMap(line => clipLine(line.map(project)))
        .map((points, i) => ({ id: i ? `${id}:${i}` : id, points }))
    }
    if (type !== 'MultiPolygon' || name === 'curbs') throw new Error(`${id}: ${type}`)
    const polygons = coordinates.map(polygon => polygon.map(ring => ring.map(project)))
    return intersection(polygons, bounds).map((polygon, i) => {
      const rings = polygon.map(ring => ring.map(point => point.map(round))
        .filter((point, j, points) => j === 0 || !same(point, points[j - 1])))
      const feature = { id: i ? `${id}:${i}` : id, rings }
      if (name === 'buildings') {
        feature.height = round(Number(row.height_roof) * 0.3048)
        if (!(feature.height > 0)) throw new Error(`${id} 需人工核查楼高`)
      }
      return feature
    })
  })
  if (!features.length || new Set(features.map(row => row.id)).size !== features.length) {
    throw new Error(`${name} 为空或编号冲突`)
  }
  return features.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

const metadata = { datasets, origin, east, radius, rotationDegrees: round(angle / radian) }
const sections = [`  "metadata": ${JSON.stringify(metadata)}`]
for (const name of ['buildings', 'sidewalks', 'curbs']) {
  const features = parts(name)
  console.log(name, features.length)
  sections.push(`  "${name}": [\n    ${features.map(f => JSON.stringify(f)).join(',\n    ')}\n  ]`)
}
const directory = new URL('../src/game/city/', import.meta.url)
await mkdir(directory, { recursive: true })
await writeFile(new URL('orchard.json', directory), `{\n${sections.join(',\n')}\n}\n`, 'utf8')
