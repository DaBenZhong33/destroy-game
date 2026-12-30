import assert from 'node:assert/strict'
import test from 'node:test'
import R from '@dimforge/rapier3d-compat'
import {Scene,Texture,Vector3} from 'three/webgpu'
import {city as source} from '../scripts/nyc/sites.mjs'
import {sampleDistrict} from '../src/game/city/sample.ts'
import {sampleFacade} from '../src/game/city/sampleFacade.ts'
import {frontage} from '../src/game/world/frontage.ts'
import {Blocks} from '../src/game/assets/facadeGeometry.ts'
import {sampleScene} from '../src/game/city/types.ts'
import {collapse} from '../src/game/destruction/collapse.ts'
import {failure,fractureFrame} from '../src/game/destruction/buckling.ts'
import {carve,chiselCut} from '../src/game/destruction/fracture.ts'
import {traceBuilding} from '../src/game/destruction/assemblies.ts'
import {blueprint,WorldState} from '../src/game/world/state.ts'
import {createSignPhysics} from '../src/game/physics/sign.ts'
import {createRubble} from '../src/game/physics/rubble.ts'
import {template} from '../src/game/interior/identity.ts'
import {instantiate} from '../src/game/interior/furniture.ts'
import {triptych} from '../src/game/interior/triptych.ts'

const id='front/b1-v1', noop=()=>{}
function part(role,i,x,y,width,height,z=14,depth=.4,owner=id) {
  return {id:owner+'/'+role+'/'+i,role,x,y,z,width,height,depth,material:'concrete',color:0,
    kind:['ground','slab','roof'].includes(role)?'floor':'wall'}
}
async function scene(t,parts) {
  const city={buildings:[],curbs:[],sidewalks:[],layout:sampleScene}
  const world=new WorldState(blueprint(city,[],parts))
  const physics=await createSignPhysics(parts,[],undefined,city)
  t.after(()=>physics.dispose())
  const rubble=createRubble(world,physics.world,noop)
  const view={parts:new Map(parts.map(p=>[p.id,p])),effects:{blocks:{emit:noop},reset:noop,burst:noop}}
  const game=collapse(world,view,{...physics,rubble,
    restore:pose=>physics.restore(pose??physics.snapshot(),world.missing,world.remnants)})
  game.restore(null)
  const collisions=[]
  function run(steps) {
    for(let i=0;i<steps;i++) {
      world.tick++
      physics.step(undefined,rubble.before(),rubble.contact)
      for(const hit of rubble.after()) {
        collisions.push(hit)
        game.crush(hit)
      }
      game.step()
    }
  }
  function strike(x,y,z=14) {
    const from=new Vector3(x,1.64,8)
    assert(game.strike(from,new Vector3(x,y,z).sub(from).normalize(),true))
    game.step()
  }
  return {world,game,rubble,physics,run,strike,collisions}
}

function sample127667() {
  const key='b127667-v1', {city,plans}=sampleDistrict(source),layer=frontage()
  sampleFacade(new Blocks(),layer,city.buildings.find(b=>b.id===key),plans.get(key))
  const {fronts}=layer.finish(new Scene(),new Texture(),new Texture())
  return {fronts,owner:'front/'+key}
}

for(const mode of ['等体积分盒','逐墙精凿一格']) test('127667：断两根柱后仍稳定，'+mode+'不应误倒',()=>{
  const {fronts,owner}=sample127667()
  const base=fronts.filter(p=>![owner+'/column/0',owner+'/column/1'].includes(p.id))
  const check=boxes=>failure(fronts,traceBuilding(owner,boxes))
  assert(!check(base))
  const split=mode==='等体积分盒'
  const walls=new Set(Array.from({length:split?12:10},(_,i)=>owner+'/side/'+i*5))
  let removed=0
  const changed=base.flatMap(p=>{
    if(!walls.has(p.id)) return p
    if(split) {
      const min=p.y-p.height/2,max=p.y+p.height/2
      return [{...p,y:(min+1.2)/2,height:1.2-min},{...p,y:(max+1.2)/2,height:max-1.2}]
    }
    const normal=p.width>p.depth?new Vector3(0,0,-1):new Vector3(-1,0,0)
    const hit=new Vector3(p.x,1.2,p.z).addScaledVector(normal,-Math.min(p.width,p.depth)/2)
    return carve(p,[chiselCut(p,hit,normal,true)],.1,()=>removed++)
  })
  const volume=boxes=>boxes.reduce((s,b)=>s+b.width*b.height*b.depth,0)
  assert.equal(removed,split?0:10)
  const loss=volume(base)-volume(changed)
  assert(split ? Math.abs(loss)<1e-8 : loss>0 && loss<=removed*.001+1e-8)
  assert(!check(changed))
})

test('实楼：通长窗台与窗间墙沿开间断开，换方向和位置不改变余料与开洞',()=>{
  for(const alongZ of [false,true]) {
    const owner=alongZ?'front/b219-v1':'front/b9132-v1'
    const panel=(role,i,x,y,width,height)=>{
      const b=part(role,i,x-13,y,width,height,31,.24,owner)
      return {...b,id:owner+'/street/'+i,...(alongZ&&{x:b.z,z:b.x,width:b.depth,depth:b.width})}
    }
    const boxes=[panel('wall',0,6,4.5,12,.6),panel('trim',1,6,4.9,12,.2)]
    for(let i=0;i<6;i++)boxes.push(panel('wall',i+2,i*2+.4,5.9,.8,1.8))
    const before=structuredClone(boxes)
    const groups=fractureFrame(boxes)
    assert.deepEqual(boxes,before)
    assert(groups.length>=3)
    for(const group of groups) {
      const axis=alongZ?'z':'x',size=alongZ?'depth':'width'
      const range=group.flatMap(b=>[b[axis]-b[size]/2,b[axis]+b[size]/2])
      assert(Math.max(...range)-Math.min(...range)<=4.21)
    }
    for(const b of boxes) {
      const pieces=groups.flat().filter(p=>p.id===b.id)
      for(const [a,s] of [['x','width'],['y','height'],['z','depth']]) {
        assert(pieces.every(p=>2*Math.abs(p[a]-b[a])+p[s]<=b[s]+1e-7))
      }
      assert(Math.abs(pieces.reduce((sum,p)=>sum+p.width*p.height*p.depth,0)-b.width*b.height*b.depth)<1e-7)
    }
  }
})

test('127667：拆光屋顶后仍按剩余上层荷载判稳，断四柱后全部楼板失稳',()=>{
  const {fronts,owner}=sample127667()
  const roofless=fronts.filter(p=>p.role!=='roof')
  assert.equal(fronts.length-roofless.length,51)
  assert(!failure(fronts,traceBuilding(owner,roofless)))
  const cut=roofless.filter(p=>p.role!=='column'||p.y>2.4)
  assert.equal(roofless.length-cut.length,4)
  for(const boxes of [cut,[...cut,fronts.find(p=>p.role==='roof')]]) {
    const result=failure(fronts,traceBuilding(owner,boxes))
    assert(result && result.demand>result.capacity && Math.abs(result.capacity-.64)<1e-8)
    assert.equal(result.loose.filter(p=>p.role==='slab').length,224)
    const split=boxes.flatMap(p=>p.role!=='wall'||p.y>2.4?p:[-1,1].map(sign=>({
      ...p,width:p.width/2,x:p.x+sign*p.width/4,
    })))
    const again=failure(fronts,traceBuilding(owner,split))
    for(const key of ['capacity','demand','margin']) assert(Math.abs(again[key]-result[key])<1e-9,key)
    assert(again.center.distanceTo(result.center)<1e-9)
  }
})

test('127667：旧版两次共振只应局部失托，内柱梁板和屋顶仍有完整支撑',async t=>{
  const {fronts,owner}=sample127667()
  const {world,game,run}=await scene(t,fronts)
  for(const [x,y,z] of [[7.219,1.2,-44.579009],[7.304,1,-39.079990]]) {
    const from=new Vector3(5.4,1.79,z)
    assert(game.strike(from,new Vector3(x,y,z).sub(from).normalize(),true))
    game.step()
    run(60)
  }
  const load=world.buildingLoads.get(owner)
  assert([...world.debris].some(d=>d.boxes.some(b=>b.role==='wall')))
  for(const [role,count] of Object.entries({column:20,beam:10,slab:224,roof:51})) {
    assert.equal([...load.parent.keys()].filter(p=>p.role===role).length,count,role)
  }
})

test('实楼：共振切断承托，失托墙梁板从静止下落，邻跨与同号下段留在原位',async t=>{
  const wall=part('wall',1,15,2,.36,4), beam=part('beam',1,15,4.15,1.8,.3)
  const slab=part('slab',1,15,4.4,2,.2)
  const other=part('wall',2,19,2,.4,4)
  const parts=[wall,beam,slab,other,part('foundation',1,17,-.15,6,.3)]
  const {world,physics,run,strike}=await scene(t,parts)
  strike(15,1.8)
  const [d]=world.debris
  assert(d.boxes.some(b=>b.id===wall.id))
  assert(d.boxes.includes(beam)&&d.boxes.includes(slab))
  assert.equal(d.body.numColliders(),d.boxes.length)
  assert(!d.velocity.lengthSq()&&!d.spin.lengthSq())
  assert(world.remnants.get(wall.id).every(b=>b.y<1.8))
  assert(world.buildingLoads.get(id).parent.has(other))
  assert(!world.surfaces.some(p=>p===beam||p===slab))
  run(27)
  assert(d.worldCenter.y<d.center.y-.6)
  const cast=(x,y)=>physics.world.castRay(new R.Ray({x,y,z:12},{x:0,y:0,z:1}),4,true)
  assert(!cast(15,4.4))
  assert(cast(19,3.8)&&cast(15,.1))
  assert(cast(15,d.worldCenter.y+4.4-d.center.y)?.collider.parent()===d.body)
})

test('室内：共振断柱后上下两层的饰板、灯具、桌子随结构楼板下落且旧碰撞撤销',async t=>{
  const slab=part('slab',1,15,4.1,3,.2,14,3)
  const frame=[part('foundation',1,15,-.15,1,.3),part('column',1,15,2,.4,4),slab]
  const upper=template+'/b1-v1/2/room/0/',lower=template+'/b1-v1/1/room/0/'
  const base={x:15,z:14,width:2.5,depth:2.5,height:.02,material:'wood',color:0,kind:'fixture'}
  const room=[{...base,id:upper+'flooring',y:4.21},{...base,id:lower+'ceiling',y:3.99},
    {...base,id:lower+'light/0',x:16,y:3.955,height:.05,width:.5,depth:.35},
    ...instantiate('table',upper+'table/0',15,4.22,14,0).parts]
  const {world,strike,run,physics}=await scene(t,[...frame,...room])
  assert.equal(world.buildingLoads.get(id).parent.size,frame.length)
  strike(15,1.8)
  const bodies=new Set()
  for(const p of [slab,...room]) {
    assert(world.missing.has(p.id),p.id)
    assert(!world.surfaces.some(b=>b.id===p.id))
    const body=[...world.debris].find(d=>d.boxes.includes(p))
    assert(body,p.id)
    bodies.add(body)
  }
  run(20)
  for(const d of bodies) assert(d.center.y-d.worldCenter.y>.3)
  assert(!physics.world.castRay(new R.Ray({x:15,y:4.95,z:11},{x:0,y:0,z:1}),6,true))
})

test('室内：完整挂画掉落后复击只削去一个体素，碰撞与余料一致',async t=>{
  const panel=triptych(template+'/b1-v1/2/room/0',15,4,14,true,0x463419)[1]
  const {rubble,world,game,run}=await scene(t,[panel])
  world.missing.add(panel.id)
  world.refreshSurfaces([panel.id])
  const d=rubble.spawn([panel],0,new Vector3(),new Vector3())
  run(10)
  assert(d.worldCenter.y<panel.y)
  const from=d.worldCenter.clone()
  from.z-=1
  assert(game.strike(from,new Vector3(0,0,1),false,true))
  game.step()
  const remaining=[...world.debris].flatMap(piece=>{
    assert.equal(piece.body.numColliders(),piece.boxes.length)
    return piece.boxes
  })
  const volume=boxes=>boxes.reduce((v,b)=>v+b.width*b.height*b.depth,0)
  assert(Math.abs(volume([panel])-volume(remaining)-.1*.1*.01)<1e-9)
  assert(remaining.every(p=>p.pixels===panel.pixels))
  assert(!rubble.hit(from,new Vector3(0,0,1),2))
})

test('实楼：最后一处支撑断开，高层与屋顶从静止同步下落',async t=>{
  const high=part('wall',0,16,9,.4,10),roof=part('roof',0,16,14.1,2,.2)
  const {world,strike,run}=await scene(t,[part('foundation',0,16,-.15,.4,.3),part('column',0,16,2,.4,4),high,roof])
  strike(16,1.7)
  const bodies=[high,roof].map(p=>[...world.debris].find(d=>d.boxes.includes(p)))
  assert(bodies.every(d=>!d.velocity.lengthSq()&&!d.spin.lengthSq()))
  run(24)
  assert(bodies.every(d=>d.center.y-d.worldCenter.y>.6))
})

test('实楼：同样的墙柱截面，支点分布和上部重心改变会影响稳定性',()=>{
  const base=part('foundation',0,0,-.15,12,.3)
  const piers=[-4,-2,2,4].map((x,i)=>part('column',i,x,2,.4,4))
  const roof=part('roof',0,0,4.1,12,.2)
  function check(removed,deck=roof) {
    const parts=[base,...piers,deck]
    return failure(parts,traceBuilding(id,parts.filter(b=>!removed.includes(b))))
  }
  assert(!check([piers[2]]))
  assert(check([piers[3]]).sway.x>0)
  assert(!check([piers[3]],{...roof,x:-2}))
  assert(check([piers[1],piers[2]]).capacity<1)
})

test('实楼：单侧墙墩断开，成片倾倒，背墙和屋顶同时转入物理',async t=>{
  const front=part('wall',0,16,2,.4,4)
  front.id=id+'/o/0'
  const high={...part('wall',1,16,9,2,10),id:id+'/o/1'}
  const back={...part('wall',2,16,7,2,14,18),id:id+'/side/1'}
  const roof=part('roof',0,16,14.5,2,1,16,4.4)
  const {world,strike,run}=await scene(t,[part('foundation',0,16,-.15,2,.3,16,4.4),front,high,back,roof])
  strike(16,1.7)
  for(const p of [high,back,roof]) {
    const boxes=[...world.debris].flatMap(d=>d.boxes.filter(b=>b.id===p.id))
    assert(world.missing.has(p.id))
    assert.equal(boxes.length,p===back?2:1)
    assert.equal(boxes.reduce((v,b)=>v+b.width*b.height*b.depth,0),p.width*p.height*p.depth)
  }
  const panel=[...world.debris].find(d=>d.boxes.includes(high))
  run(24)
  assert(panel.worldCenter.z<panel.center.z-.4 && panel.matrix.elements[5]<.997)
  run(180)
  assert([...world.debris].some(d=>d.boxes.some(b=>b.id===high.id)&&Math.abs(d.matrix.elements[5])<.5))
})
