import assert from 'node:assert/strict'
import test from 'node:test'
import {Vector3} from 'three/webgpu'
import {sampleScene} from '../src/game/city/types.ts'
import {collapse} from '../src/game/destruction/collapse.ts'
import {blueprint,WorldState} from '../src/game/world/state.ts'
import {createSignPhysics} from '../src/game/physics/sign.ts'
import {createRubble} from '../src/game/physics/rubble.ts'

const a='front/b1-v1',b='front/b2-v1'
function block(id,role,x,y,width,height) {
  return {id:id+'/'+role+'/0',role,x,y,z:12,width,height,depth:.4,kind:'wall',color:0,material:'brick'}
}

for (const contact of [false,true]) test('连锁：'+(contact?'落板实际撞断邻栋承托，再释放上方构件':'同一落板擦过空隙，不波及邻楼'),async t=>{
  const x=contact?16:18
  const brace=block(b,'column',x,1,.1,2)
  const cap=block(b,'beam',x+.25,2.05,.6,.1)
  const trim=block(b,'trim',x+.5,2.2,.1,.2)
  const roof=block(a,'roof',14,5.2,5,.4)
  const parts=[block(a,'foundation',12,-.15,.5,.3),block(a,'column',12,2.5,.35,5),roof,
    block(b,'foundation',x,-.15,.5,.3),brace,cap,trim]
  const city={buildings:[],curbs:[],sidewalks:[],layout:sampleScene}
  const world=new WorldState(blueprint(city,[],parts)),noop=()=>{}
  const physics=await createSignPhysics(parts,[],undefined,city)
  t.after(()=>physics.dispose())
  const rubble=createRubble(world,physics.world,noop)
  const view={parts:new Map(parts.map(p=>[p.id,p])),effects:{blocks:{emit:noop},reset:noop,burst:noop}}
  const game=collapse(world,view,{...physics,rubble})
  assert(game.strike(new Vector3(12,1.64,7),new Vector3(0,1.36,5).normalize(),true))
  game.step()
  assert(world.missing.has(roof.id))
  const prior=world.buildingLoads.get(b)
  assert(prior.parent.get(trim)===cap&&!world.cuts.has(cap.id))
  const events=[]
  for(;world.tick<100;world.tick++) {
    physics.step(undefined,rubble.before(),rubble.contact)
    for(const hit of rubble.after()) {
      if(game.crush(hit)) events.push(hit)
    }
    game.step()
  }
  if(contact) {
    assert(events.some(e=>e.source===roof.id&&e.id===cap.id&&e.speed>2.65),JSON.stringify(events))
    assert(world.cuts.has(cap.id)&&world.missing.has(trim.id)&&!world.cuts.has(trim.id))
    assert(!world.buildingLoads.get(b).parent.has(trim))
    assert([...world.debris].some(d=>d.boxes.some(p=>p.id===trim.id)))
  } else {
    assert.equal(world.buildingLoads.get(b),prior)
    assert.equal(game.secondary,0)
    assert.deepEqual(events,[])
  }
})
