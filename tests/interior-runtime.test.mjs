import test from 'node:test'
import assert from 'node:assert/strict'
import {samples} from '../scripts/interior/samples.mjs'
import {buildInteriorPlans} from '../src/game/interior/assembly.ts'
import {template} from '../src/game/interior/plan.ts'
import {interiorSupport} from '../src/game/interior/support.ts'

test('正式室内装配：20 栋逐层用途、模板、入口和路径目标稳定',()=>{
  const bundle=buildInteriorPlans(samples())
  assert.equal(bundle.records.length,20)
  assert.equal(bundle.floors.length,120)
  assert.equal(bundle.parts.length,58265)
  assert.equal(new Set(bundle.parts.map(part=>part.id)).size,bundle.parts.length)

  const entries=[]
  const parts=new Map(bundle.parts.map(p=>[p.id,p]))
  for(const floor of bundle.floors) {
    for(const room of floor.rooms) {
      const get=key=>parts.get(room.id+'/'+key)
      const board=get('flooring'),ceiling=get('ceiling'),light=get('light/0')
      assert.equal(board.flooring,floor.style.pattern)
      assert.equal(board.color,floor.style.floor)
      assert.equal(ceiling.color,floor.style.ceiling)
      assert(Math.abs(ceiling.y-ceiling.height/2-light.y-light.height/2)<1e-6)
      if (room.open) {
        assert.equal(get('wall/2'),undefined)
        assert.equal(get('print/0'),undefined)
      } else {
        assert.equal(get('wall/2').color,floor.style.accent)
        const daylight=floor.parts.some(p=>p.id.startsWith(room.id+'/wall/2/daylight/'))
        for(let i=0;i<3;i++) {
          const painting=get('print/'+i)
          if(painting)assert.equal(painting.pixelPitch,.02)
          else assert(daylight,room.id+' 无采光洞却丢失挂画')
        }
      }
    }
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
      assert.equal(floor.shopAccess.length,floor.entryRoutes.length)
      for (const access of floor.shopAccess) {
        const entry=floor.entryRoutes.find(e=>e.source===access.entrance)
        const room=floor.rooms.find(r=>r.id===access.room)
        assert(entry && room && ['收银区','卖场','生鲜区','展示间'].includes(room.name))
        assert(Math.hypot(access.path[0].x-entry.inside.x,access.path[0].z-entry.inside.z)<.08)
        const end=access.path.at(-1)
        assert(end.x>=room.door.x0 && end.x<=room.door.x1 && end.z>=room.door.z0 && end.z<=room.door.z1)
      }
    } else {
      assert.equal(floor.shopAccess.length,0)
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

test('室内承托：20 栋完好时无悬空件，逐栋撤板仅释放同栋全部室内件',()=>{
  const {records,parts}=buildInteriorPlans(samples())
  const decks=records.flatMap(r=>r.members.filter(m=>['ground','slab','roof'].includes(m.role))
    .map(({id,role,box:[x,y,z,width,height,depth]})=>({id,role,x,y,z,width,height,depth})))
  const unsupported=interiorSupport([...decks,...parts])
  assert.deepEqual(unsupported(parts.map(p=>p.id),new Set(),new Map()),[])
  for(const record of records) {
    const removed=new Set(decks.filter(p=>p.id.startsWith('front/'+record.id+'/')).map(p=>p.id))
    const loose=unsupported(removed,removed,new Map()).flat()
    const expected=parts.filter(p=>p.id.startsWith(template+'/'+record.id+'/'))
    assert.equal(loose.length,expected.length)
    assert.deepEqual(new Set(loose),new Set(expected))
  }
})

test('室内承托：隔墙局部失托只带走断开的余料和对应挂画，不借相邻家具承托',()=>{
  const floor=buildInteriorPlans([samples().find(r=>r.id==='b127667-v1')]).floors[1]
  const room=floor.rooms[1].id
  const get=key=>floor.parts.find(p=>p.id===room+'/'+key)
  const board=get('flooring'),wall=get('wall/2'),base=get('wall/2/skirting')
  const slab={...board,id:'front/b127667-v1/slab/1',role:'slab',width:6,depth:4,height:.18,y:floor.base-.09}
  const unsupported=interiorSupport([slab,...floor.parts])
  const left={...wall,x:wall.x-1.25,width:1.9}
  const island={...wall,x:wall.x+.38,width:.36,height:.8}
  const loose=unsupported([wall.id],new Set(),new Map([[wall.id,[left,island]]])).flat()
  assert.deepEqual(new Set(loose),new Set([island,get('print/1'),get('print/2')]))
  assert(!loose.includes(base))
  const fallen=unsupported([board.id],new Set([board.id]),new Map()).flat()
  assert(fallen.some(p=>p.id.endsWith('/tv/glass')))
  assert(fallen.every(p=>p.id.startsWith(room+'/')&&!p.id.includes('/wall/')))
})
