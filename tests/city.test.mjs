import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const file = new URL('../src/game/city/orchard.json', import.meta.url)
const { metadata, buildings, sidewalks, curbs } = JSON.parse(readFileSync(file, 'utf8'))

test('纽约街区：检查中心线原点、四角地块和相对地面楼高', () => {
  assert.deepEqual(metadata.origin, [-73.98911478706, 40.720315664317])
  assert.equal(metadata.rotationDegrees, 21.706)
  for (const [id, x, z] of [
    ['719052', -7.649, 7.695], ['552817', -7.585, -8.048],
    ['330336', 7.501, -7.217], ['175067', 7.956, 7.656]
  ]) {
    const lot = buildings.find(row => row.id === id)
    assert.ok(lot?.rings[0].some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.02), id)
  }
  assert.ok(buildings.every(row => Number.isFinite(row.height) && row.height > 0))
  const corner = buildings.find(row => row.id === '719052')
  assert.ok(Math.abs(corner.height - 55.04 * 0.3048) < 0.001)
})

test('纽约街区：裁剪结果不越界，编号唯一，环闭合且绕向一致', () => {
  assert.equal(metadata.radius, 100)
  assert.deepEqual([buildings.length, sidewalks.length, curbs.length], [121, 10, 29])
  for (const layer of [buildings, sidewalks, curbs]) {
    assert.equal(new Set(layer.map(row => row.id)).size, layer.length)
    for (const row of layer) {
      for (const [i, points] of (row.rings ?? [row.points]).entries()) {
        assert.ok(points.length >= (row.rings ? 4 : 2))
        let area2 = 0
        for (const [j, [x, z]] of points.entries()) {
          assert.ok(Math.max(Math.abs(x), Math.abs(z)) <= metadata.radius, row.id)
          if (j === 0) continue
          const [a, b] = points[j - 1]
          assert.ok(a !== x || b !== z, row.id)
          area2 += a * z - b * x
        }
        if (row.rings) {
          assert.deepEqual(points[0], points.at(-1))
          assert.equal(Math.sign(area2), i === 0 ? 1 : -1, row.id)
        }
      }
    }
  }
})

test('纽约街区：近景路缘贴合人行道，四个方向的车行道宽度与实测一致', () => {
  const edge = new Set(sidewalks.flatMap(row => row.rings.flat()).map(p => p.join(',')))
  const near = curbs.flatMap(row => row.points).filter(([x, z]) => Math.max(Math.abs(x), Math.abs(z)) < 40)
  assert.ok(near.length > 300)
  for (const point of near) assert.ok(edge.has(point.join(',')), point.join(','))

  for (const [axis, distance, width] of [[0, -15, 7.36], [0, 15, 7.26], [1, -15, 7.48], [1, 15, 7.67]]) {
    const hits = []
    for (const { points } of curbs) {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i]
        if ((a[axis] <= distance) === (b[axis] <= distance)) continue
        const t = (distance - a[axis]) / (b[axis] - a[axis])
        const cross = a[1 - axis] + t * (b[1 - axis] - a[1 - axis])
        if (Math.abs(cross) < 10) hits.push(cross)
      }
    }
    assert.equal(hits.length, 2)
    assert.ok(Math.abs(Math.abs(hits[0] - hits[1]) - width) < 0.02)
  }
})
