import assert from 'node:assert/strict'
import test from 'node:test'
import {verifyStructure} from '../scripts/nyc/structure.mjs'

test('逐栋结构验收：损窗、断柱、去基础、重建和支撑路径与留档一致',()=>{
  const records=verifyStructure()
  assert.equal(records.length,20)
  for (const {id,inventory} of records) {
    for (const member of inventory) {
      let p=member, hops=0
      while(p[4]!==null) {
        assert(++hops<inventory.length,id+' 支撑循环')
        p=inventory[p[4]]
      }
      assert.equal(p[2],'foundation',id+' 路径未到地基')
    }
  }
})
