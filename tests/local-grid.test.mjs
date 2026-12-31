import assert from 'node:assert/strict'
import test from 'node:test'
import {connected,cutGroups} from '../src/game/destruction/connectivity.ts'
import {carve,chiselCut} from '../src/game/destruction/fracture.ts'
import {bendBoxes} from '../src/game/destruction/materialRules.ts'
import {localGrid,gridCell} from '../src/game/engine/localGrid.ts'
import {materials} from '../src/game/engine/materials.ts'
import {axes,dimensions,occupancy} from '../src/game/engine/occupancy.ts'
import {pitch} from '../src/game/engine/pitch.ts'
import {sixLab,sixSources} from '../src/game/world/sixLab.ts'

function visit(parts,check) {
  for(const box of parts) {
    const g=occupancy(box)
    assert.equal(box.grid.pitch,.1)
    for(const a of axes) {
      const cell=(g[a].origin-box.grid.origin[a])/pitch
      assert(Math.abs(cell-Math.round(cell))<1e-7)
      assert(Math.abs(g[a].count*pitch-box[dimensions[a]])<1e-7)
    }
    for(let k=0;k<g.z.count;k++) for(let j=0;j<g.y.count;j++) for(let i=0;i<g.x.count;i++) {
      const point={x:g.x.center(i),y:g.y.center(j),z:g.z.center(k)}
      check(gridCell(box,point),box,point)
    }
  }
}

const wall={kind:'wall',material:'wood',color:0x123456,x:0,y:0,z:0,width:3.6,height:.4,depth:.2}
test('局部网格跨负块、格面和远处薄片去重，平移不改变格号',()=>{
  const sources=[{...wall,id:'thin',x:-1.65,width:.02,material:'glass'},
    {...wall,id:'wall'},{...wall,id:'buried'},{...wall,id:'far',x:1000000,width:.01}]
  function cells(origin) {
    const {parts,count,covered}=localGrid('A',sources,origin)
    assert.deepEqual(covered,['buried'])
    assert.equal(count,37*4*2)
    const all=new Map()
    visit(parts,(cell,b)=>{
      assert(!all.has(cell.id))
      all.set(cell.id,b.id)
      assert.equal(cell.material,cell.x===-17?'glass':'wood')
    })
    assert.equal(all.size,count)
    return all
  }
  assert.deepEqual(cells(),cells({x:7.123,y:-5.77,z:0.7}))
  assert.throws(()=>localGrid('A',[{...wall,grid:{pitch:.2}}]),/10 厘米/)
})

test('六种材料共格混排，分裂后原色和格号唯一，精凿只移除命中的一格',()=>{
  const rows=Object.entries(materials).map(([material,{color}],i)=>({
    ...wall,id:'strip/'+i,y:(i-2.5)*.4,material,color}))
  const build=()=>localGrid('mix',rows).parts
  const cells=parts=>{
    const map=new Map()
    visit(parts,cell=>{
      assert(!map.has(cell.id))
      map.set(cell.id,cell)
    })
    return map
  }
  const expected=cells(build())
  const pieces=cutGroups(build(),'x',-.36)
  assert.equal(pieces.length,2)
  assert(pieces.every(group=>new Set(group.map(p=>p.material)).size===6))
  assert.deepEqual(cells(pieces.flat()),expected)
  const edited=pieces[0].flatMap(b=>{
    const point={x:-.4,y:b.y+.05,z:.05}
    const hit=gridCell(b,point)
    assert(expected.delete(hit.id))
    assert.equal(hit.x,-5)
    return carve(b,[chiselCut(b,point,{x:-1,y:0,z:0},true)])
  })
  assert.deepEqual(cells([...edited,...pieces[1]]),expected)
  assert.deepEqual(cells(build()),cells(pieces.flat()))
})

test('金属梁分段弯折两次后仍可用原格号精凿',()=>{
  const [beam]=localGrid('beam',[{...wall,material:'metal',role:'beam',id:'span'}]).parts
  const cells=boxes=>{
    const ids=new Set()
    visit(boxes,cell=>{
      assert(!ids.has(cell.id))
      ids.add(cell.id)
    })
    return ids
  }
  const expected=cells([beam])
  const bent=bendBoxes(bendBoxes([beam],.42),.19)
  assert.deepEqual(cells(bent),expected)
  const b=bent[0]
  const point={x:b.x,y:b.y+.15,z:b.z+.1}
  const hit=gridCell(b,point)
  assert.equal(hit.id,'beam@-18,1,0')
  const cut=chiselCut(beam,point,{x:0,y:0,z:-1},true,b)
  const remains=carve(beam,[cut],pitch,undefined,[b])
  expected.delete(hit.id)
  assert.deepEqual(cells([...remains,...bent.slice(1)]),expected)
})

test('六层样楼逐格唯一，六种材质逐一替换全楼及重建后占格和编号相同',()=>{
  const sources=sixSources(), initial=sixLab()
  const {parts}=initial
  assert.equal(initial.experiment,'teardown')
  assert.deepEqual(initial.sections,[])
  assert.equal(connected([...parts]).length,1)
  assert(parts.every(p=>p.anchor===(p.role==='foundation') && p.protected===p.anchor))
  const byId=new Map(sources.map(p=>[p.id,p]))
  const seen=new Set()
  const counts={}
  for(const p of parts) {
    const source=byId.get(p.id.split('@')[0])
    assert.equal(p.color,source.color)
    assert.equal(p.material,source.material)
  }
  visit(parts,({x,y,z,material,id},p,point)=>{
    assert(Math.abs(point.x-(x+.5)*pitch)<1e-7 && Math.abs(point.y-(y+.5)*pitch)<1e-7 &&
      Math.abs(point.z-(z+.5)*pitch)<1e-7)
    assert.equal(id,'b15298-v1@'+[x,y,z].join(','))
    const key=(x*1024+y)*1024+z
    assert(!seen.has(key),p.id)
    seen.add(key)
    counts[material]=(counts[material]??0)+1
  })
  assert.equal(seen.size,845423)
  assert.deepEqual(counts,{wood:181092,concrete:620553,metal:28927,glass:5715,fabric:9136})
  for(const level of [1,2,3,4,5,6]) {
    const floor=parts.filter(p=>p.id.includes('b15298-v1/'+level+'/'))
    for(const name of ['/flooring@','/ceiling@','/wall/','/print/']) assert(floor.some(p=>p.id.includes(name)),level+' '+name)
  }
  for(const role of ['window','door','column','slab','roof','beam']) {
    assert(parts.some(p=>p.role===role))
  }
  assert.equal(parts.filter(p=>p.kind==='step').length,92)
  const geometry=boxes=>boxes.map(({id,x,y,z,width,height,depth,grid})=>[id,x,y,z,width,height,depth,grid])
  const expected=geometry(parts)
  for(const [material,{color}] of Object.entries(materials)) {
    const copy=localGrid('b15298-v1',sources.map(p=>({...p,material,color})))
    assert.equal(copy.count,seen.size)
    assert.equal(copy.covered.length,572)
    assert(copy.parts.every(p=>p.material===material && p.color===color))
    assert.deepEqual(geometry(copy.parts),expected)
  }
  assert.deepEqual(sixLab().parts,parts)
})
