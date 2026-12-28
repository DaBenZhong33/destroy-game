import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {samples} from './samples.mjs'
import {audit,auditEntry,auditLink} from './audit.mjs'
import {generateFloor,template} from '../../src/game/interior/plan.ts'

export function check(records,override) {
  const ids=new Set()
  const floors=[]
  let minArea=Infinity,maxCoverage=0
  for(const record of records) {
    const reversed={...record,members:record.members.toReversed(),stories:record.stories.toReversed()}
    let previous
    for(const {level} of record.stories) {
      const p=generateFloor(record,level,override)
      assert.deepEqual(p.diagnostics,[],p.id+' '+p.diagnostics.join('；'))
      assert.deepEqual(p,generateFloor(reversed,level,override),p.id+' 倒序重建不一致')
      assert.deepEqual([...audit(record,p),...auditEntry(record,p),...(previous?auditLink(previous,p):[])],[],p.id)
      for(const part of p.parts) {
        assert(!ids.has(part.id),part.id)
        ids.add(part.id)
      }
      assert(p.rooms.length && p.items.length,p.id)
      for(const room of p.rooms) {
        const b=room.bounds,area=(b.x1-b.x0-.2)*(b.z1-b.z0-.2)
        const contents=p.items.filter(i=>i.id.startsWith(room.id+'/'))
        const tv=contents.find(i=>i.model==='tvStand')
        if(tv) {
          const seat=contents.find(i=>i.model==='sofa'||i.model==='sectional')
          assert(seat && tv.turn===(seat.turn+2)%4,room.id+' 电视未朝向沙发')
        }
        const used=contents.reduce((sum,{bounds:r})=>sum+(r.x1-r.x0)*(r.z1-r.z0),0)
        assert(area>=5 && used>0 && used<=area*.5,room.id+' 净面积或占地比异常 '+area+' / '+used)
        minArea=Math.min(minArea,area)
        maxCoverage=Math.max(maxCoverage,used/area)
      }
      floors.push({building:record.id,level,use:p.use,basis:p.inference.basis,rooms:p.rooms.length,
        items:p.items.length,parts:p.parts.length,routes:p.routes.length,skipped:p.skipped.length,
        entries:p.reserved.filter(r=>r.type==='entry').length})
      previous=p
    }
  }
  const sum=key=>floors.reduce((n,p)=>n+p[key],0)
  return {template,buildings:records.length,levels:floors.length,entries:sum('entries'),
    links:floors.length-records.length,rooms:sum('rooms'),items:sum('items'),parts:ids.size,
    routes:sum('routes'),skipped:sum('skipped'),minArea:+minArea.toFixed(2),
    maxCoverage:+maxCoverage.toFixed(3),floors}
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const records=samples()
  assert.equal(records.length,20)
  assert.equal(records.reduce((n,r)=>n+r.members.length,0),33458)
  for(const use of [undefined,'office','home','shop']) {
    const {floors,...summary}=check(records,use)
    assert.equal(floors.length,120)
    if(!use) for(const b of records) {
      const rows=floors.filter(p=>p.building===b.id)
      console.log(b.id,rows.map(p=>[p.level,p.use,p.rooms,p.items,p.skipped].join('/')).join(' '))
    }
    console.log(use??'混合',summary)
  }
}
