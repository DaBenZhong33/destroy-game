import test from 'node:test'
import assert from 'node:assert/strict'
import {samples} from '../scripts/interior/samples.mjs'
import {buildInteriorPlans} from '../src/game/interior/assembly.ts'
import {template} from '../src/game/interior/plan.ts'

test('正式室内装配：20 栋逐层用途、模板、入口和路径目标稳定',()=>{
  const bundle=buildInteriorPlans(samples())
  assert.equal(bundle.records.length,20)
  assert.equal(bundle.floors.length,120)
  assert.equal(bundle.parts.length,54663)
  assert.equal(new Set(bundle.parts.map(part=>part.id)).size,bundle.parts.length)

  const entries=[]
  for(const floor of bundle.floors) {
    assert.equal(floor.template,template)
    assert.deepEqual(floor.diagnostics,[])
    assert.equal(floor.routes.length,floor.routeTargets.length)
    assert(floor.routeTargets.some(target=>target.kind==='room'))
    assert(floor.routeTargets.some(target=>target.kind==='landing'))
    for(const target of floor.routeTargets) {
      assert(Number.isFinite(target.point.x) && Number.isFinite(target.point.z),target.id)
    }
    if(floor.level===1) {
      assert(floor.entryRoutes.length)
      entries.push(...floor.entryRoutes)
      for(const route of floor.entryRoutes) {
        assert.notDeepEqual(route.outside,route.inside)
        assert(floor.routeTargets.some(target=>target.kind==='entry' && target.id===route.source))
      }
      assert.equal(floor.use,'shop')
    } else {
      assert.equal(floor.entryRoutes.length,0)
      assert.equal(floor.use,'home')
    }
    const top=floor.level===bundle.records.find(record=>record.id===floor.building).stories.length
    assert.equal(floor.parts.some(part=>part.kind==='step'),!top)
  }
  assert.equal(entries.length,33)

  for(const record of bundle.records) {
    const floors=bundle.floors.filter(floor=>floor.building===record.id)
    for(const [i,lower] of floors.slice(0,-1).entries()) {
      const upper=floors[i+1]
      assert(lower.routeTargets.some(target=>target.kind==='landing' && target.id.endsWith('/up')))
      assert(upper.routeTargets.some(target=>target.kind==='landing' && target.id.endsWith('/down')))
      assert(lower.parts.some(part=>part.kind==='step'))
    }
  }
})
