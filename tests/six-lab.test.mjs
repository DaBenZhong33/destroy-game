import assert from 'node:assert/strict'
import test from 'node:test'
import {Color,Matrix4,Quaternion,Scene,Vector3} from 'three/webgpu'
import {collapse} from '../src/game/destruction/collapse.ts'
import {gridCell,localGrid} from '../src/game/engine/localGrid.ts'
import {locomotion} from '../src/game/gameplay/locomotion.ts'
import {resolveTarget} from '../src/game/gameplay/target.ts'
import {createSignPhysics} from '../src/game/physics/sign.ts'
import {createRubble} from '../src/game/physics/rubble.ts'
import {modelView} from '../src/game/rendering/models.ts'
import {sixLab} from '../src/game/world/sixLab.ts'
import {blueprint,WorldState} from '../src/game/world/state.ts'

const noop=()=>{}
const sample=sixLab()

test('从样楼门外连续走上六层并原路返回，转角和各层梯口可站稳',()=>{
  const {city,parts,yard}=sample
  const p={...yard.home},walk=locomotion(city,[],parts,new Set(),yard.limit)
  // 沿实楼入口路线行走，冷柜与柱角的转向点按取整后的走廊向内移半格。
  const hall=[[13.97,2.81],[12.25,2.81],[11.55,2.8],[11.55,2.05],[3.6,2.05],
    [3.6,1.5],[3.3,1.5],[3.3,1.2],[2.75,1.2],[2.75,.8],[1.6,.8]]
  function follow(path) {
    for(const [x,z] of path) {
      for(let n=0;n<250;n++) {
        const d=Math.hypot(p.x-x,p.z-z)
        if(d<.04) break
        p.yaw=Math.atan2(p.x-x,p.z-z)
        walk(p,0,1,Math.min(.04,d),false,1/60)
      }
      assert(Math.hypot(p.x-x,p.z-z)<.04,'未到达 '+[x,z])
    }
  }
  follow(hall)
  const levels=[.2,3.8,6.9,10,13.1,16.2]
  const landing=level=>{
    assert(walk.safe(p))
    assert(Math.abs(p.y-levels[level])<1e-6)
  }
  landing(0)
  const stair=[[1.6,-.2],[-1.74,-.15],[-1.74,.71],[1.6,.7]]
  for(let i=1;i<levels.length;i++) {follow(stair);landing(i)}
  for(let i=levels.length-2;i>=0;i--) {follow(stair.toReversed());landing(i)}
  follow(hall.toReversed())
  assert(walk.safe(p))
  assert.equal(p.y,0)
})

async function setup(t,initial=sample) {
  const world=new WorldState(initial)
  const {parts,city,yard}=initial
  const physics=await createSignPhysics(parts,[],yard.limit,city)
  t.after(()=>physics.dispose())
  const rubble=createRubble(world,physics.world,noop,noop,physics.fixedId)
  const events=[]
  const effects={blocks:{emit:(p,c,d,x,y,z,cell)=>{
    const point=new Vector3(x,y,z)
    if(cell.matrix) point.applyMatrix4(cell.matrix.clone().invert())
    events.push(gridCell(p,point))
  }},reset:()=>events.length=0,burst:noop}
  const game=collapse(world,{parts:new Map(parts.map(p=>[p.id,p])),effects},{...physics,rubble,
    restore:()=>physics.restore(physics.snapshot(),world.missing,world.remnants)})
  game.restore()
  const walk=locomotion(city,[],parts,world.missing,yard.limit,world.surfaceIndex)
  const scene=new Scene()
  const draw=modelView(scene,world,new Map(parts.map(p=>[p.id,p])))
  function display() {
    draw()
    const box=(...values)=>values.map(x=>Math.round(x*10000)).join(',')
    // 此处只比较生成瞬间，后续运动由独立的姿态测试覆盖。
    const solids=[...world.surfaces,...[...world.debris].flatMap(d=>d.boxes)]
    const expected=solids.map(p=>box(p.x,p.y,p.z,p.width,p.height,p.depth,p.color))
    const actual=[],matrix=new Matrix4(),color=new Color()
    for(const mesh of scene.children) {
      const colors=mesh.geometry.getAttribute('cellColor')
      for(let i=0;i<mesh.count;i++) {
        mesh.getMatrixAt(i,matrix)
        const m=matrix.elements
        const tint=color.fromBufferAttribute(colors,i).getHex()
        actual.push(box(m[12],m[13],m[14],m[0],m[5],m[10],tint))
      }
    }
    assert.deepEqual(actual.sort(),expected.sort())
  }
  function colliders() {
    display()
    const key=(id,x,y,z,w,h,d)=>id+'/'+[x,y,z,w,h,d].map(v=>Math.round(v*10000)).join(',')
    const expected=world.surfaces.map(p=>key(p.id,p.x,p.y,p.z,p.width,p.height,p.depth))
    const actual=[]
    physics.world.forEachCollider(c=>{
      const id=physics.fixedId(c.handle)
      if(!id) return
      const {x,y,z}=c.translation(),size=c.halfExtents()
      actual.push(key(id,x,y,z,2*size.x,2*size.y,2*size.z))
    })
    assert.deepEqual(actual.sort(),expected.sort())
  }
  function step() {
    world.tick++
    physics.step(undefined,rubble.before(),rubble.contact)
    for(const hit of rubble.after()) game.crush(hit)
    game.step()
  }
  return {world,game,rubble,walk,colliders,events,step}
}

test('实楼精凿外墙、窗、板和室内各层，发射格、射线进深、固定碰撞和重建相符',async t=>{
  const {world,game,rubble,walk,colliders,events}=await setup(t)
  assert.equal(world.debris.size+world.buildingLoads.size,0)
  colliders()
  for(const [pos,direction,sequence] of [
    [[15.5,1.64,2.15],[-1,0,0],['concrete','concrete',null]],
    [[15.5,1.64,1.45],[-1,0,0],['glass',null]],
    [[-12.55,5.44,-.25],[0,-1,0],['concrete','concrete',null]],
    [[-12.35,1.84,-1.65],[0,0,-1],['wood','concrete']],
    [[-11.15,1.84,1.95],[0,0,1],['wood','wood']],
    [[9.05,1.84,-2.05],[0,-1,0],['wood','concrete']],
    [[9.05,1.84,-2.05],[0,1,0],['concrete','concrete']],
  ]) {
    const origin=new Vector3(...pos),dir=new Vector3(...direction)
    assert(walk.safe({x:origin.x,y:origin.y-1.64,z:origin.z}))
    const aim=()=>resolveTarget(world,rubble,origin,dir,0)
    const first=aim()
    for(const [step,material] of sequence.entries()) {
      const hit=aim()
      if(!material) {assert.equal(hit,undefined);break}
      assert.equal(hit.part.material,material)
      assert(Math.abs(hit.distance-first.distance-step*.1)<1e-7)
      const cell=hit.cell
      assert.deepEqual(cell,gridCell(hit.part,hit.point))
      if(step===sequence.length-1) break
      assert(game.strike(origin,dir,false,true))
      assert(game.step())
      assert.deepEqual(events.at(-1),cell)
      assert.equal(world.cutLog.at(-1).removed,1)
      assert.equal(world.cutLog.at(-1).edits[0].id,hit.part.id)
      colliders()
    }
    game.restore()
    assert.deepEqual(aim(),first)
    assert.equal(world.remnants.size+world.debris.size+world.missing.size+world.cutLog.length,0)
    colliders()
  }
})

test('六层的外墙、隔墙和脚下板面共 18 个落点分别按实际材质精凿，重建恢复原格',async t=>{
  const {world,game,walk,rubble,colliders,events}=await setup(t)
  const hits=[]
  for(const [index,height] of [.2,3.8,6.9,10,13.1,16.2].entries()) {
    // 三、四、六层避开书架与其他家具。
    const x=[2,3,5].includes(index)?-11.75:-12.35
    for(const [px,z,direction,role,material] of [
      [4.45,.05,[0,0,-1],'wall','concrete'],
      [x,-1.65,[0,0,-1],undefined,'wood'],
      [3.75,.35,[-.6,-1.64,0],index?'slab':'ground','concrete'],
    ]) {
      assert(walk.safe({x:px,y:height,z}))
      const eye=new Vector3(px,height+1.64,z),dir=new Vector3(...direction).normalize()
      const aim=()=>resolveTarget(world,rubble,eye,dir,0)
      const {part,cell}=aim()
      assert.equal(part.role,role)
      if(!role) assert.equal(part.kind,'wall')
      assert.equal(cell.material,material)
      hits.push({aim,part,cell})
      if(role==='ground') {
        const count=events.length,records=world.cutLog.length
        assert(game.strike(eye,dir,false,true))
        game.step()
        const dent=world.cuts.get(part.id)?.at(-1)
        assert(dent?.single && dent.thin)
        assert.deepEqual(gridCell(part,dent),cell)
        assert.equal(events.length,count)
        assert.equal(world.cutLog.length,records)
        assert.deepEqual(aim().cell,cell,'首层地坪首击仅记录损伤')
      }
      assert(game.strike(eye,dir,false,true))
      assert(game.step())
      assert.deepEqual(events.at(-1),cell)
      assert.notEqual(aim()?.cell.id,cell.id)
      assert.equal(world.cutLog.at(-1).removed,1)
    }
    colliders()
  }
  assert.equal(new Set(events.map(c=>c.id)).size,18)
  assert.equal(world.cutLog.at(-1).after.voxels,845423-18)
  game.restore()
  assert.equal(world.cuts.size,0)
  for(const {aim,part,cell} of hits) {
    assert.equal(aim().part.id,part.id)
    assert.deepEqual(aim().cell,cell)
  }
  colliders()
})

test('侧墙两次共振后能走过缺口，邻近货架仍挡路，重建恢复原碰撞',async t=>{
  const {world,walk,game,colliders,events}=await setup(t)
  function forward(x,z,yaw=0) {
    const player={...sample.yard.home,x,z,yaw}
    for(let i=0;i<60;i++) walk(player,0,1,.06,false,1/60)
    return player
  }
  assert(forward(15.5,2.8,Math.PI/2).x<12)
  for(const x of [11.5,9.25]) {
    const start=forward(x,5)
    assert(start.z>=4)
    for(const elevation of [-.56,.34]) {
      const before=events.length,records=world.cutLog.length
      assert(game.strike(new Vector3(x,1.64,5),new Vector3(0,elevation,-1).normalize(),true))
      game.step()
      const added=world.cutLog.slice(records)
      const record=added.at(-1)
      assert.equal(events.length-before,added.reduce((sum,row)=>sum+row.removed,0))
      assert.equal(new Set(events.map(cell=>cell.id)).size,events.length)
      assert.equal(record.after.voxels,845423-events.length)
      assert(record.edits.length>1)
      assert.equal(world.debris.size,Number(x===9.25 && elevation<0))
      if(x===9.25 && elevation>0) assert.equal(added[0].source,0)
      walk.rubble(world.debris)
      colliders()
    }
    const through=forward(x,5)
    assert(walk.safe(through))
    assert.equal(through.y,.2)
    if(x===11.5) assert(through.z<1.5)
    else {
      assert(through.z>3.4 && through.z<3.6)
      const blocker=world.surfaces.find(b=>b.id.includes('/shelf/') && b.y>.2 &&
        Math.abs(b.x-x)<=b.width/2+.3 && Math.abs(b.z+b.depth/2+.3-through.z)<.01)
      assert(blocker)
    }
    game.restore()
    assert.deepEqual(forward(x,5),start)
  }
})

test('混材试件脱离后转动，碰撞仍到格面，复击仅删原局部命中格',async t=>{
  const source={kind:'voxel',x:.05,y:.05,z:.05,width:.1,height:.1,depth:.1,color:0x883322,material:'wood'}
  const {parts}=localGrid('mix',[
    {...source,id:'base',anchor:true,protected:true},
    {...source,id:'pin',y:.15},
    {...source,id:'board',y:.3,width:.7,height:.2},
    {...source,id:'lamp',y:.45,width:.5,material:'glass',color:0x98bbf0},
  ])
  const {world,game,rubble,events,step}=await setup(t,blueprint(sample.city,[],parts,sample.yard,'teardown'))
  assert(game.strike(new Vector3(.05,.15,2),new Vector3(0,0,-1),false,true))
  game.step()
  assert.equal(world.debris.size,1)
  const [piece]=world.debris
  assert.deepEqual(new Set(piece.boxes.map(b=>b.material)),new Set(['wood','glass']))
  piece.body.setTranslation({x:1,y:2,z:1},true)
  piece.body.setRotation(new Quaternion().setFromAxisAngle(new Vector3(0,1,0),1.3),true)
  step()
  for(const {box,collider} of piece.colliders) {
    const size=collider.halfExtents()
    assert(Math.abs(size.x*2-box.width)<1e-6 && Math.abs(size.y*2-box.height)<1e-6 && Math.abs(size.z*2-box.depth)<1e-6)
  }
  const origin=new Vector3(.05,.45,2).applyMatrix4(piece.matrix)
  const dir=new Vector3(0,0,-1).transformDirection(piece.matrix)
  const target=resolveTarget(world,rubble,origin,dir,0)
  assert.equal(target.cell.id,'mix@0,4,0')
  assert.equal(target.cell.material,'glass')
  assert(game.strike(origin,dir,false,true))
  game.step()
  assert.deepEqual(events.at(-1),target.cell)
  assert.equal(world.cutLog.at(-1).source,piece.serial)
  assert.equal(world.cutLog.at(-1).removed,1)
  assert.equal(resolveTarget(world,rubble,origin,dir,0),undefined)
  assert.deepEqual(new Set([...world.debris].flatMap(d=>d.boxes.map(b=>b.material))),new Set(['wood','glass']))
})
