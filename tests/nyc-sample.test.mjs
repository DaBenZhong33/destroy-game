import assert from 'node:assert/strict'
import test from 'node:test'
import {Scene,Texture} from 'three/webgpu'
import {city as source} from '../scripts/nyc/sites.mjs'
import {verifyBoundaries} from '../scripts/nyc/boundaries.mjs'
import {json} from '../scripts/nyc/io.mjs'
import {sampleDistrict,shopTop,spans} from '../src/game/city/sample.ts'
import {sampleFacade} from '../src/game/city/sampleFacade.ts'
import {structureRecord,bearingMember,contacts,levels,core} from '../src/game/city/structureRecord.ts'
import {groundPart} from '../src/game/destruction/structure.ts'
import {areaCut} from '../src/game/destruction/fracture.ts'
import {sampleScene} from '../src/game/city/types.ts'
import {district} from '../src/game/city/district.ts'
import {Blocks} from '../src/game/assets/facadeGeometry.ts'
import {frontage} from '../src/game/world/frontage.ts'
import {assemblies,unanchored} from '../src/game/destruction/assemblies.ts'
import {inStreet} from '../src/game/gameplay/walk.ts'
import {roadTiles} from '../src/game/city/road.ts'
import {validateSnapshot,readSnapshot} from '../src/game/persistence/snapshot.ts'

const {city,plans}=sampleDistrict(source)

function build(buildings) {
  const fixed=new Blocks(),layer=frontage()
  for (const b of buildings) if(plans.has(b.id)) sampleFacade(fixed,layer,b,plans.get(b.id))
  return {fixed,parts:layer.finish(new Scene(),new Texture(),new Texture()).fronts}
}
const {fixed,parts}=build(city.buildings)

test('跨栋接缝：全部承重件无重叠，贴邻墙和基础从端点到端点逐高度贴合',()=>{
  const report=verifyBoundaries(parts)
  assert.equal(report.pairs,16)
  assert.equal(report.segments,21)
  assert.equal(report.length,232.701)
  assert(report.sections>=1402)
  const reversed=sampleDistrict({...source,buildings:[...source.buildings].reverse()})
  for(const [id,plan] of plans) assert.deepEqual(reversed.plans.get(id).walls,plan.walls)
})

test('跨栋接缝：能检出毫米级墙体和地基穿入、退缩',()=>{
  for(const id of ['front/b284703-v1/side/20','front/b284703-v1/foundation/7']) {
    const resize=delta=>parts.map(p=>p.id===id?{...p,depth:p.depth+delta}:p)
    assert.throws(()=>verifyBoundaries(resize(.001)),/跨栋重叠/)
    assert.throws(()=>verifyBoundaries(resize(-.001)),/接缝/)
  }
})

test('结构档案：逐栋保留层高依据，结构角色、安装关系和入口可重现',()=>{
  const groups=assemblies(parts), again=assemblies(build([...city.buildings].reverse()).parts)
  for(const [id,plan] of plans) {
    const key='front/'+id
    const b=city.buildings.find(b=>b.id===id)
    const file=structureRecord(b,plan,groups.get(key))
    assert.deepEqual(file,structureRecord(b,plan,again.get(key)))
    assert.equal(file.layout,sampleScene)
    assert.equal(file.source.height.source,'oti')
    assert.equal(file.source.floors.source,'hpd')
    assert.equal(file.structure.method,'template')
    assert.equal(file.stories.length,plan.record.floors.value)
    assert.equal(file.stories.at(-1).top,plan.record.height.value)
    assert.equal(file.stories[0].entrances.length,plan.fronts.reduce((n,r)=>n+r.doors,0))
    const byId=new Map(file.members.map(m=>[m.id,m]))
    for(const m of file.members) {
      assert(m.supports.every(s=>byId.has(s)))
      if(m.role==='wall') assert(!m.supports.some(s=>['trim','door','window'].includes(byId.get(s).role)))
    }
  }
  assert.throws(()=>structureRecord(city.buildings[0],plans.values().next().value,[{id:'front/other'}]))
})

test('实楼场景：独立快照保留 20 栋真实位置、完整外环与高度，旧样板不变',()=>{
  const original=district(source)
  assert.equal(original.buildings.find(b=>b.id==='120').height,7.75)
  assert.equal(city.buildings.length,source.buildings.length)
  assert.equal(city.buildings.find(b=>b.id==='b719052-v1').height,16.776)
  assert(!city.buildings.some(b=>b.id==='120'))
  assert.equal(plans.size,20)
  for(const site of json('data/nyc/sites.json')) {
    const actual=city.buildings.find(b=>b.id===site.id),raw=source.buildings.find(b=>b.id===site.key)
    assert.equal(actual.height,raw.height)
    assert.deepEqual(actual.rings,raw.rings)
    assert.equal(plans.get(site.id).record.id,site.id)
  }
  assert(Math.abs(Math.max(...parts.filter(p=>p.role==='roof').map(p=>p.y+p.height/2))-47.244)<1e-5)
  assert.throws(()=>sampleDistrict(original))
})

test('实楼场景：合并共线短边，保留内凹与转角，不给窄缝塞橱窗',()=>{
  assert.equal(spans([[0,0],[1,0],[1,1]],[0,1]).length,2)
  assert.equal(plans.get('b719052-v1').fronts.length,2)
  const side=plans.get('b175067-v1').fronts.filter(r=>r.face.id==='o')
  assert.equal(side.length,5)
  assert.equal(side.filter(r=>!r.doors&&!r.shops).length,2)
  for(const r of side.filter(r=>r.width<3))assert(r.rows.every(n=>!n))
})

test('实楼场景：逐面颜色、开口数与档案一致，玻璃和门后没有实墙',()=>{
  const groups=assemblies(parts)
  assert.equal(groups.size,20)
  let faces=0,colors=0
  for(const [id,{fronts,record}] of plans) {
    const all=groups.get('front/'+id)
    assert(all.length>0)
    assert.equal(unanchored('front/'+id,all).length,0,id+' 初始部件悬空')
    for(const face of record.faces) {
      faces++
      const runs=fronts.filter(r=>r.face.id===face.id)
      const prefix='front/'+id+'/'+face.id+'/'
      const members=all.filter(p=>p.id.startsWith(prefix))
      const walls=members.filter(p=>p.material==='brick'||p.material==='concrete')
      const windows=members.filter(p=>p.material==='glass'&&p.y>shopTop)
      const doors=members.filter(p=>p.material==='wood'&&Math.abs(p.height-2.39)<1e-6)
      assert(walls.length && windows.length,prefix)
      assert.equal(doors.length,runs.reduce((n,r)=>n+r.doors,0))
      assert.deepEqual(members.map(p=>p.id),members.map((_,i)=>prefix+i))
      const expected=face.color.value??(face.material.value==='玻璃'?'#526574':'#948c80')
      if(face.color.value)colors++
      assert(walls.every(p=>p.color===parseInt(expected.slice(1),16)),prefix)
      const {rise,rows}=runs[0]
      for(let i=0;i<rows.length;i++) {
        if(face.rows.value?.[i+1]!=null)assert.equal(rows[i],face.rows.value[i+1])
        const visible=windows.filter(w=>Math.abs(w.y-shopTop-rise*(i+.49))<.001)
        assert.equal(visible.length,runs.reduce((n,r)=>n+r.rows[i],0),prefix)
      }
      for(const opening of [...windows,...doors]) {
        const horizontal=face.id==='r'
        const across=(a,b)=>horizontal?Math.abs(a.x-b.x)<b.width/2:Math.abs(a.z-b.z)<b.depth/2
        assert(!walls.some(w=>across(opening,w)&&Math.abs(opening.y-w.y)<w.height/2),opening.id)
      }
    }
  }
  assert.equal(faces,24)
  assert.equal(colors,20)
})

test('实楼场景：112 处凸直角只有一份墙料，接缝两侧不留空洞',()=>{
  const groups=assemblies(parts)
  let corners=0, layers=0
  for(const building of city.buildings.filter(b=>plans.has(b.id))) {
    const walls=groups.get('front/'+building.id).filter(p=>p.role==='wall')
    const ring=building.rings[0].slice(0,-1)
    for(const [i,[x,z]] of ring.entries()) {
      const [ax,az]=ring.at(i-1), [bx,bz]=ring[(i+1)%ring.length]
      const a=Math.hypot(ax-x,az-z), b=Math.hypot(bx-x,bz-z)
      if(((x-ax)*(bz-z)-(z-az)*(bx-x))/(a*b)<.999)continue
      corners++
      const sx=Math.sign((ax-x)/a+(bx-x)/b), sz=Math.sign((az-z)/a+(bz-z)/b)
      const check=(dx,dz,y)=>{
        const hits=walls.filter(w=>Math.abs(w.x-x-sx*dx)<w.width/2 &&
          Math.abs(w.z-z-sz*dz)<w.depth/2 && Math.abs(w.y-y)<w.height/2)
        assert.equal(hits.length,1,building.id+' 顶点 '+i+' 高度 '+y+' '+hits.map(p=>p.id))
      }
      for(const y of [.06,1.7,3.45]) {
        check(.14,.14,y)
        for(const d of [.279,.281]) {
          check(d,.14,y)
          check(.14,d,y)
        }
      }
      // 高层玻璃可能距端点仅 3.7 厘米，只取窗洞之外的角柱。
      check(.02,.02,10.54)
      for(const {top} of levels(plans.get(building.id))) {
        layers++
        for(const d of [.279,.281]) {
          check(d,.14,top-.03)
          check(.14,d,top-.03)
        }
      }
    }
    for(const p of walls)for(const q of walls) {
      if(p.id>=q.id)continue
      const overlap=Math.min((p.width+q.width)/2-Math.abs(p.x-q.x),
        (p.depth+q.depth)/2-Math.abs(p.z-q.z),(p.height+q.height)/2-Math.abs(p.y-q.y))
      assert(overlap<1e-7,p.id+' 与 '+q.id+' 重叠 '+overlap)
    }
  }
  assert.equal(corners,112)
  assert.equal(layers,670)
})

test('逐层柱梁、楼板和井洞无交叠；地坪与门槛耐凿，基底和楼上不套用地面切削',()=>{
  const groups=assemblies(parts)
  assert.equal(fixed.walls.xyz.length,0)
  for(const b of city.buildings.filter(b=>plans.has(b.id))) {
    const plan=plans.get(b.id), members=groups.get('front/'+b.id)
    const structure=members.filter(bearingMember)
    contacts(structure,(a,c)=>{
      assert(Math.min((a.width+c.width)/2-Math.abs(a.x-c.x),(a.depth+c.depth)/2-Math.abs(a.z-c.z),
        (a.height+c.height)/2-Math.abs(a.y-c.y))<1e-6,a.id+' 与 '+c.id+' 重叠')
    })
    const {holes}=core(b,plan)
    assert.equal(holes.length,b.id==='b1158170-v1'?2:1)
    for(const p of structure) {
      assert.equal(groundPart(p),p.role==='ground')
      assert.equal(!!areaCut(p,p).thin,p.role==='ground')
      if(p.role==='ground'||p.role==='foundation'||p.role==='roof') continue
      for(const h of holes) assert(p.x+p.width/2<=h.x0+1e-6 || p.x-p.width/2>=h.x1-1e-6 ||
        p.z+p.depth/2<=h.z0+1e-6 || p.z-p.depth/2>=h.z1-1e-6,p.id+' 侵入井洞')
    }
    for(const door of members.filter(p=>p.role==='door')) {
      assert(structure.some(p=>p.role==='ground' && Math.abs(p.x-door.x)<p.width/2+.04 &&
        Math.abs(p.z-door.z)<p.depth/2+.04),door.id+' 没有门槛')
    }
    for(const {level,base,top} of levels(plan)) {
      const row=structure.filter(p=>p.y>=base && p.y<top)
      assert.equal(row.filter(p=>p.role==='column').length,4)
      assert.equal(row.filter(p=>p.role==='beam').length,2)
      assert(row.some(p=>p.role==='wall'&&p.id.includes('/side/')))
      assert(row.some(p=>p.role===(top===b.height?'roof':'slab') && Math.abs(p.y+p.height/2-top)<1e-6),b.id+' '+level)
    }
  }
})

test('实楼场景：调整遍历次序不改变部件复现，尺寸和归属有效',()=>{
  const again=new Map(build([...city.buildings].reverse()).parts.map(p=>[p.id,p]))
  assert.equal(again.size,parts.length)
  for(const p of parts) {
    assert([p.width,p.height,p.depth].every(n=>Number.isFinite(n)&&n>0),p.id)
    assert.match(p.id,/^front\/b\d+-v1\/(?:o|r|side|column|beam|ground|slab|roof|foundation)\/\d+$/)
    assert.deepEqual(p,again.get(p.id))
  }
})

test('实楼场景：向最远临街面、退界处和原门槛铺设独立路基',()=>{
  const roads=roadTiles(city)
  const support=(x,z)=>roads.some(p=>Math.abs(x-p.x)<=p.width/2 && Math.abs(z-p.z)<=p.depth/2)
  for(const [x,z] of [[2,-53.49],[53.32,-3],[-11,38],[10,26],[9,15],[-15,7.5]]) {
    assert(inStreet(x,z,city.layout) && support(x,z))
  }
  assert(!inStreet(57,0,city.layout))
  assert(!inStreet(-10,28,city.layout))
  assert(!inStreet(-11,38))
  assert(!inStreet(53,0))
})

test('实楼场景：存档要求版本和部件同时匹配，旧档迁移、侧招和样板区应力不得串入',()=>{
  const save={scene:sampleScene,version:2,player:{x:53,y:0,z:2,yaw:0,pitch:0},
    stress:Array(24).fill(0),failed:[],rubble:[],damage:[],
    cuts:[{id:'road/1/1:2',x:53,y:0,z:2,radius:.1}],
    sign:{detached:false,held:false,sleeping:true,x:-8.02,y:4.5,z:6.77,qx:0,qy:0,qz:0,qw:1}}
  const part=id=>id===save.cuts[0].id
  const read=s=>readSnapshot(s,part,undefined,sampleScene)
  assert.equal(read(save),save)
  assert(!validateSnapshot(save,part))
  assert(!readSnapshot(save,part,'asset'))
  for(const patch of [{scene:'orchard20-4'},{scene:'orchard20-4-demo'},{scene:'orchard20-3'},{scene:'orchard20-2'},{scene:'orchard20-1'},{scene:'orchard-1'},{scene:'workshop',model:'asset'},{player:{...save.player,x:56.1}},
    {player:{...save.player,x:-11,z:28}},{stress:Array(24).fill(1)},{failed:[0]},
    {sign:{...save.sign,detached:true}},{cuts:[{...save.cuts[0],id:'decor/301'}]}])
    assert.equal(read({...save,...patch}),undefined)
})
