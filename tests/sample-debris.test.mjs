import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector3} from 'three/webgpu';
import {sampleScene} from '../src/game/city/types.ts';
import {blueprint,WorldState} from '../src/game/world/state.ts';
import {createSignPhysics} from '../src/game/physics/sign.ts';
import {createRubble} from '../src/game/physics/rubble.ts';
import {collapse} from '../src/game/destruction/collapse.ts';
import {resolveTarget} from '../src/game/gameplay/target.ts';
import {locomotion} from '../src/game/gameplay/locomotion.ts';
import {spawn} from '../src/game/gameplay/walk.ts';

const city={layout:sampleScene,buildings:[],curbs:[],sidewalks:[]};
const id='front/b1-v1';
function part(role,n,y,z,width,height,depth) {
  return {id:id+'/'+role+'/'+n,role,x:0,y,z,width,height,depth,color:0,
    kind:role==='slab'?'floor':'wall',material:'concrete'};
}
// 两个独立单格梁头从背柱伸出，先放下可跨越的宽板，再放下能夹走的墙块。
const deck=part('slab',0,.21,0,3,.16,.8);
const block=part('wall',0,.64,0,.6,.4,.8);
const low=part('beam',0,.18,-.45,.05,.1,.1);
const high=part('beam',1,.49,-.45,.05,.1,.1);
const parts=[part('foundation',0,-.15,-.6,.2,.3,.2),part('column',0,.5,-.6,.2,1,.2),
  low,deck,high,block];
const noop=()=>{};
const direction=(from,to)=>new Vector3().copy(to).sub(from).normalize();
const eye=new Vector3(-2,1.64,-.45);
const volume=boxes=>boxes.reduce((v,b)=>v+b.width*b.height*b.depth,0);

async function setup(t) {
  const world=new WorldState(blueprint(city,[],parts));
  const physics=await createSignPhysics(parts,[],undefined,city);
  t.after(()=>physics.dispose());
  const rubble=createRubble(world,physics.world,noop);
  const walk=locomotion(city,[],parts,world.missing,undefined,world.surfaceIndex);
  const building=collapse(world,{parts:new Map(parts.map(p=>[p.id,p])),
    effects:{blocks:{emit:noop},burst:noop,reset:noop}},{
    rubble,remove:physics.remove,replace:physics.replace,
    restore:()=>physics.restore(physics.snapshot(),world.missing,world.remnants),
  });
  function step(target) {
    world.tick++;
    const moving=rubble.before(target);
    physics.step(undefined,moving,rubble.contact);
    if (moving) for (const collision of rubble.after()) building.crush(collision);
    building.step();
    walk.rubble(world.debris);
  }
  function settle() {
    for (let i=0;i<240&&!rubble.stable();i++) step();
    assert.ok(rubble.stable());
  }
  function detach(joint) {
    const dir=direction(eye,joint);
    assert.equal(resolveTarget(world,rubble,eye,dir,0)?.part.id,joint.id);
    assert.ok(building.strike(eye,dir,false,true));
    assert.ok(building.step());
    assert.ok(!rubble.stable());
  }
  building.restore(null);
  assert.equal(world.buildingLoads.get(id).failed.size,0);
  assert.ok(walk.safe({x:eye.x,y:0,z:eye.z}));
  return {world,rubble,physics,building,walk,step,settle,detach};
}

test('实楼残骸：两次精凿后堆叠阻路，夹走小块可通行，落地能继续拆',async t=>{
  const {world,rubble,building,walk,step,settle,detach}=await setup(t);
  detach(low);
  settle();
  detach(high);
  settle();
  assert.equal(world.debris.size,2);
  const [base,top]=world.debris;
  const contact=base.body.collider(0).contactCollider(top.body.collider(0),.01);
  assert.ok(contact&&contact.normal1.y>.99);
  function cross() {
    const player={...spawn(),x:-2,y:0,z:0,yaw:0};
    for (let i=0;i<80;i++) walk(player,1,0,.05,false,1/60);
    return player;
  }
  const blocked=cross();
  assert.ok(blocked.y>.14&&blocked.y<.17&&blocked.x<-.5);
  const from=new Vector3(0,1.64,1.8);
  const pick=x=>resolveTarget(world,rubble,from,direction(from,{x,y:.1,z:0}),2);
  assert.equal(pick(1).piece,base);
  assert.equal(pick(1).allowed,false);
  const hit=pick(0);
  assert.equal(hit.piece,top);
  assert.equal(hit.allowed,true);
  rubble.grab(hit.piece);
  const target=from.clone().addScaledVector(new Vector3(1,0,0),2.6);
  for (let i=0;i<60;i++) step(target);
  assert.ok(top.worldCenter.distanceTo(target)<.05);
  rubble.release();
  settle();
  assert.ok(cross().x>1.9);
  assert.ok(!walk.safe({x:top.worldCenter.x,y:0,z:top.worldCenter.z}));
  const dir=direction(from,top.worldCenter);
  assert.equal(resolveTarget(world,rubble,from,dir,0)?.piece,top);
  assert.ok(building.strike(from,dir,false,true));
  assert.ok(building.step());
  const remains=[...world.debris].flatMap(d=>d.boxes).filter(b=>b.id===block.id);
  assert.ok(volume(remains)>0&&volume(remains)<volume([block]));
});

test('实楼残骸：下落、夹持、停稳和伤害待结算时重建，旧刚体与旧碰撞全部清空',async t=>{
  const {world,rubble,physics,building,walk,step,settle,detach}=await setup(t);
  const initialCount=physics.world.colliders.len();
  for (const phase of ['fall','grab','settled','pending']) {
    detach(low);
    settle();
    detach(high);
    step();
    const debris=[...world.debris];
    assert.equal(debris.length,2);
    if (phase==='fall') assert.ok(debris[1].body.linvel().y<0);
    else settle();
    if (phase==='grab') {
      const from=new Vector3(0,1.64,1.8);
      const hit=resolveTarget(world,rubble,from,direction(from,debris[1].worldCenter),2);
      assert.ok(hit.allowed);
      rubble.grab(hit.piece);
      step(from.clone().addScaledVector(new Vector3(1,0,0),2.6));
      assert.ok(rubble.held);
    }
    if (phase==='pending') {
      const column=parts.find(p=>p.role==='column');
      assert.ok(building.strike(eye,direction(eye,column),false,true));
      assert.ok(world.cuts.has(column.id));
    }
    building.restore(null);
    walk.rubble(world.debris);
    assert.equal(building.step(),false);
    assert.ok(debris.every(d=>!d.body.isValid()));
    assert.equal(physics.world.bodies.len(),0);
    assert.equal(physics.world.colliders.len(),initialCount);
    assert.equal(world.debris.size,0);
    assert.ok(rubble.stable()&&!rubble.held);
    assert.equal(world.cuts.size+world.missing.size+world.supports.retained.size,0);
    assert.equal(world.buildingLoads.get(id).parent.size,parts.length);
    assert.equal(building.secondary,0);
    for (let i=0;i<10;i++) step();
    assert.equal(resolveTarget(world,rubble,eye,direction(eye,low),0)?.part.id,low.id);
    assert.deepEqual(world.surfaces,parts);
  }
});
