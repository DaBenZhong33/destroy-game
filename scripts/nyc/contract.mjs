import assert from 'node:assert/strict'

const id = /^b[1-9]\d*-v[1-9]\d*$/
const positive = n => Number.isFinite(n) && n > 0
const count = n => Number.isSafeInteger(n) && n >= 0
const fields = {
  height: positive,
  year: n => Number.isInteger(n) && n >= 1000 && n <= 9999,
  floors: positive,
  color: v => typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v),
  material: v => typeof v === 'string' && v.trim().length > 0,
  rows: v => Array.isArray(v) && v.some(count) && v.every(n => n === null || count(n)),
  doors: count,
  shops: count,
  escape: v => typeof v === 'boolean',
}

export const unknown = note => ({value:null, method:'unknown', confidence:'none', source:null, note})
export const datum = (value, source, confidence, method='source') => ({value, source, confidence, method})

function observation(name, item, sources) {
  assert(item && typeof item === 'object', name)
  if (item.method === 'unknown') {
    assert(item.value === null && item.confidence === 'none' && item.source === null && item.note?.trim(), name)
    return
  }
  assert(['source','measured','image','manual','template'].includes(item.method), name)
  assert(['high','medium','low'].includes(item.confidence) && (item.method !== 'template' || item.confidence === 'low'), name)
  assert(typeof item.source === 'string' && Object.hasOwn(sources, item.source), name)
  assert(fields[name](item.value), name)
}

function unique(set, key) {
  assert(!set.has(key), '重复编号 ' + key)
  set.add(key)
}

export function validateArchive({schema, scene, sources, buildings}) {
  assert(schema === 1 && /^orchard20-[1-9]\d*$/.test(scene))
  for (const [key, src] of Object.entries(sources)) assert(key && src.version?.trim() && src.ref?.trim())
  assert(Array.isArray(buildings) && buildings.length)
  const active = new Set(), geometry = new Set()
  for (const b of buildings) {
    assert(id.test(b.id))
    unique(active, b.id)
    if (b.replaces !== undefined) assert(id.test(b.replaces) && b.replaces !== b.id)
    for (const name of ['height','year','floors']) observation(name, b[name], sources)
    const pieces = new Set(), faces = new Set(), used = new Set()
    assert(b.pieces.length && b.faces.length)
    for (const p of b.pieces) {
      assert(/^p[1-9]\d*$/.test(p.id) && Object.hasOwn(sources,p.source) && typeof p.key === 'string' && /^\d+$/.test(p.key) && count(p.polygon))
      unique(pieces, p.id)
      unique(geometry, JSON.stringify([p.source,p.key,p.polygon]))
    }
    for (const f of b.faces) {
      assert(/^[or]([2-9]|[1-9]\d+)?$/.test(f.id) && pieces.has(f.piece))
      unique(faces, f.id)
      assert(Number.isFinite(f.bearing) && f.bearing >= 0 && f.bearing < 360)
      assert(Array.isArray(f.edges) && f.edges.length && f.edges.every(count))
      for (const edge of f.edges) unique(used, f.piece+'/'+edge)
      for (const name of ['color','material','rows','doors','shops','escape']) observation(name, f[name], sources)
    }
  }
  for (const b of buildings) assert(!active.has(b.replaces), '原址旧楼仍在当前场景')
}
