import assert from 'node:assert/strict'
import {Scene,Texture} from 'three/webgpu'
import {city as source} from './sites.mjs'
import {Blocks} from '../../src/game/assets/facadeGeometry.ts'
import {sampleDistrict} from '../../src/game/city/sample.ts'
import {sampleFacade} from '../../src/game/city/sampleFacade.ts'
import {collapse} from '../../src/game/destruction/collapse.ts'
import {hardness} from '../../src/game/destruction/damage.ts'
import {materials} from '../../src/game/engine/materials.ts'
import {buildSampleInteriors} from '../../src/game/interior/assembly.ts'
import {createRubble} from '../../src/game/physics/rubble.ts'
import {createSignPhysics} from '../../src/game/physics/sign.ts'
import {frontage} from '../../src/game/world/frontage.ts'
import {blueprint,WorldState} from '../../src/game/world/state.ts'

const {city,plans}=sampleDistrict(source)
const targets=process.argv.slice(2).map(n=>/^\d+$/.test(n)?'b'+n+'-v1':n)
const jobs=city.buildings.filter(b=>plans.has(b.id)&&(!targets.length||targets.includes(b.id)))
assert.equal(jobs.length,targets.length||20,'楼号重复、无效或缺少样本')
const noop=()=>{}
const structural=p=>['wall','column','beam','slab','roof'].includes(p.role)

// 高度按旋转后盒子的实际顶面算；墙跨度在原墙局部轴上合并同一刚体的多块墙墩。
function measure(debris) {
  let top=-Infinity,mass=0,moment=0,wallSpan=0,splitBodies=0
  for(const d of debris) {
    const m=d.matrix.elements
    let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity,frame=false
    for(const p of d.boxes) {
      if(!structural(p))continue
      frame=true
      const y=m[1]*p.x+m[5]*p.y+m[9]*p.z+m[13]
      top=Math.max(top,y+(Math.abs(m[1])*p.width+Math.abs(m[5])*p.height+Math.abs(m[9])*p.depth)/2)
      const kg=p.width*p.height*p.depth*materials[p.material].density
      mass+=kg
      moment+=kg*y
      if(p.role!=='wall')continue
      x0=Math.min(x0,p.x-p.width/2)
      x1=Math.max(x1,p.x+p.width/2)
      z0=Math.min(z0,p.z-p.depth/2)
      z1=Math.max(z1,p.z+p.depth/2)
    }
    wallSpan=Math.max(wallSpan,x1-x0,z1-z0)
    if(frame&&d.level>0)splitBodies++
  }
  assert(mass>0&&wallSpan>0,'未找到结构残骸或墙体')
  return {top,center:moment/mass,wallSpan,splitBodies}
}

async function check(building) {
  const {id}=building,layer=frontage()
  sampleFacade(new Blocks(),layer,building,plans.get(id))
  const {fronts}=layer.finish(new Scene(),new Texture(),new Texture())
  const interior=buildSampleInteriors([building],new Map([[id,plans.get(id)]]),fronts,city.layout)
  const parts=[...fronts,...interior.parts]
  const world=new WorldState(blueprint({...city,buildings:[building]},[],parts))
  const columns=fronts.filter(p=>p.role==='column'&&p.y-p.height/2<.6)
  assert(columns.length&&interior.parts.length,'缺少底层柱或室内装配')
  // 单栋空场保留固定地面，避免邻楼和街具改变支承；不替代街面实击。
  const physics=await createSignPhysics(parts,[],256)
  try {
    const rubble=createRubble(world,physics.world,noop,noop,physics.fixedId)
    const game=collapse(world,{
      parts:new Map(parts.map(p=>[p.id,p])),effects:{blocks:{emit:noop},reset:noop,burst:noop},
    },{...physics,rubble,restore:()=>physics.restore(physics.snapshot(),world.missing,world.remnants)})
    // 通过正式恢复入口一次撤掉首层柱，由承重图决定其余结构和室内件是否脱落。
    const damage=columns.map(p=>({id:p.id,amount:hardness[p.material],point:[p.x,p.y,p.z]}))
    game.restore({damage,cuts:[],retained:[],failed:[],stress:[...world.supports.stress],rubble:[]})
    const released=new Set([...world.debris].flatMap(d=>d.boxes.map(b=>b.id)))
    const frame=fronts.filter(p=>structural(p)&&!columns.includes(p))
    assert(frame.some(p=>p.role==='roof')&&frame.every(p=>world.missing.has(p.id)&&released.has(p.id)),
      '整楼未完全脱落或结构件丢失')
    const volumes=new Map(frame.map(p=>[p.id,p.width*p.height*p.depth]))
    for(const d of world.debris)for(const p of d.boxes)if(volumes.has(p.id))
      volumes.set(p.id,volumes.get(p.id)-p.width*p.height*p.depth)
    for(const [key,error] of volumes)assert(Math.abs(error)<1e-7,key+' 脱落前后体积不一致')
    const initial=measure(world.debris)
    while(world.tick<12000&&!rubble.stable()) {
      world.tick++
      physics.step(undefined,rubble.before(),rubble.contact)
      for(const hit of rubble.after())game.crush(hit)
      game.step()
    }
    const roots=rubble.roots()
    const rootless=[...roots.values()].filter(root=>root===null).length
    const rest=measure(world.debris)
    const topRatio=rest.top/initial.top,centerRatio=rest.center/initial.center
    const errors=[]
    if(!rubble.stable()||roots.size!==world.debris.size)errors.push('未停稳')
    if(rootless)errors.push('无根残骸')
    if(!rubble.stats.splits||!rest.splitBodies)errors.push('结构未二次断裂')
    if(!(topRatio<.8&&centerRatio<.7))errors.push('堆积过高')
    if(Math.max(initial.wallSpan,rest.wallSpan)>4.21)errors.push('墙片过宽')
    return {id,columns:columns.length,frame:frame.length,interior:interior.parts.length,
      steps:world.tick,bodies:world.debris.size,active:[...world.debris].filter(d=>!d.body.isSleeping()&&!d.body.isFixed()).length,rootless,
      ...rubble.stats,initial,rest,topRatio,centerRatio,errors}
  }finally{physics.dispose()}
}

for(const building of jobs) {
  try {
    const result=await check(building)
    console.log(JSON.stringify(result))
    if(result.errors.length)process.exitCode=1
  }catch(error) {
    console.error(building.id,error)
    process.exitCode=1
  }
}
