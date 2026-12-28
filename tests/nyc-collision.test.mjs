import assert from 'node:assert/strict';
import test from 'node:test';
import {Vector3} from 'three/webgpu';
import {sampleScene} from '../src/game/city/types.ts';
import {collapse} from '../src/game/destruction/collapse.ts';
import {locomotion} from '../src/game/gameplay/locomotion.ts';
import {spawn} from '../src/game/gameplay/walk.ts';
import {closingContact,createRubble} from '../src/game/physics/rubble.ts';
import {createSignPhysics} from '../src/game/physics/sign.ts';
import {blueprint,WorldState} from '../src/game/world/state.ts';

const city={layout:sampleScene,buildings:[],curbs:[],sidewalks:[]};
const rest=new Vector3();
const noop=()=>{};
const block=(id,x,y,width,height)=>({id,x,y,z:0,width,height,depth:.6,material:'brick',kind:'wall',color:0});
async function scene(t,parts=[]) {
  const world=new WorldState(blueprint(city,[],parts));
  const physics=await createSignPhysics(parts,[],undefined,city);
  t.after(()=>physics.dispose());
  const rubble=createRubble(world,physics.world,noop,undefined,physics.fixedId);
  const view={parts:new Map(parts.map(p=>[p.id,p])),effects:{blocks:{emit:noop},reset:noop,burst:noop}};
  const game=collapse(world,view,{...physics,rubble});
  function step() {
    world.tick++;
    const moving=rubble.before();
    physics.step(undefined,moving,rubble.contact);
    return moving?rubble.after():[];
  }
  return {world,physics,rubble,game,step};
}

test('多盒对多盒：同一落板只结算一次，质心低速时取旋转最快的入射端',async t=>{
  const target=block('support',0,.2,4,.4);
  const {physics,rubble,step}=await scene(t,[target]);
  physics.replace(target.id,[-1,1].map(x=>({...target,x,width:1.8})));
  const boxes=[-1,1].map(x=>block('slab/'+x,x,.596,2,.4));
  const slab=rubble.spawn(boxes,2,new Vector3(0,-.1,0),new Vector3(0,0,-3));
  slab.age=5;
  const hits=step();
  assert.equal(hits.length,1);
  const [hit]=hits;
  assert.equal(hit.source,boxes[1].id);
  assert.equal(hit.id,target.id);
  assert.equal(hit.serial,slab.serial);
  assert.ok(hit.point[0]>1.8 && Math.abs(hit.speed-(.1+3*hit.point[0]))<1e-5);
  assert.equal(rubble.stats.impacts,1);
  assert.deepEqual(step(),[]);
});

test('预测擦过无冲量、切向滑动及分离不结算，反向流形仍取最强闭合点',()=>{
  const first={com:rest,spin:new Vector3(0,0,-3),velocity:rest};
  const points=[{x:1,y:0,z:0},{x:2,y:0,z:0}];
  function contact(impulse,flipped=false) {
    const manifold={
      numContacts:()=>2,contactImpulse:i=>i?impulse:0,normal:()=>({x:0,y:flipped?1:-1,z:0}),
      numSolverContacts:()=>2,solverContactPoint:i=>points[i],
    };
    return closingContact({contactPair:(a,b,visit)=>visit(manifold,flipped)},1,2,first);
  }
  assert.equal(contact(0),undefined);
  assert.equal(contact(1,true).speed,6);
  first.spin.setScalar(0);
  first.velocity=new Vector3(12,0,0);
  assert.equal(contact(1),undefined);
  first.velocity.y=4;
  assert.equal(contact(1,true),undefined);
});

test('纯平移流形仅取等速的首点，换法线仍须重新比较',()=>{
  const reads=[];
  const world={contactPair:(a,b,visit)=>{
    for (const [i,normal] of [new Vector3(-1,0,0),new Vector3(0,-1,0)].entries()) {
      visit({normal:()=>normal,numContacts:()=>4,contactImpulse:j=>j===3?1:0,numSolverContacts:()=>4,
        solverContactPoint:j=>{reads.push([i,j]);return {x:i,y:j,z:0};}},false);
    }
  }};
  const first={com:rest,spin:rest,velocity:new Vector3(-4,-7,0)};
  const second={com:rest,spin:rest,velocity:new Vector3(0,-1,0)};
  const hit=closingContact(world,1,2,first,second);
  assert.equal(hit.speed,6);
  assert.deepEqual(hit.point.toArray(),[1,0,0]);
  assert.deepEqual(reads,[[0,0],[1,0]]);
});

test('砖墙低能量不伤，命中后冷却 18 步，空击不计新增损伤',async t=>{
  const wall=block('wall',0,.5,4,1);
  const {world,game}=await scene(t,[wall]);
  const hit={id:wall.id,point:[-1,.5,.3],speed:5,mass:75};
  assert.ok(!game.crush(hit));
  hit.mass=76;
  assert.ok(game.crush(hit));
  hit.point[0]=1;
  world.tick=17;
  assert.ok(!game.crush(hit));
  world.tick=18;
  assert.ok(game.crush(hit));
  world.tick=36;
  hit.point[0]=10;
  assert.ok(!game.crush(hit));
  assert.equal(game.secondary,2);
  assert.equal(world.cuts.get(wall.id).length,2);
});

test('多楼密集步才减至三轮，回落恢复，单楼、零星邻墙和休眠件不触发',async t=>{
  const {world,rubble,physics}=await scene(t,[{...block('front/b1-v1/foundation/0',0,-.15,1,.3),role:'foundation'}]);
  const count=()=>physics.world.numSolverIterations;
  const initial=physics.world.colliders.len(),dt=physics.world.timestep;
  function add(n,id) {
    const pieces=[];
    for (let i=0;i<n;i++) {
      const k=world.debris.size;
      const boxes=Array.from({length:6},(_,j)=>({
        ...block('front/b'+id+'-v1/wall/'+k,(k%20)-10,1+j*.1,.6,.1),
        z:Math.floor(k/20)-10,role:'wall',
      }));
      pieces.push(rubble.spawn(boxes,2,rest,rest));
    }
    return pieces;
  }
  add(301,1);
  rubble.before();
  assert.equal(count(),4);
  add(73,2);
  rubble.before();
  assert.equal(count(),4);
  const [extra]=add(1,2);
  rubble.before();
  assert.equal(count(),3);
  extra.body.sleep();
  rubble.before();
  assert.equal(count(),4);
  for (const d of world.debris) d.body.sleep();
  assert.equal(rubble.before(),false);
  assert.equal(count(),10);
  assert.equal(physics.world.timestep,dt);
  assert.equal(physics.world.bodies.len(),375);
  assert.equal(physics.world.colliders.len(),initial+2250);
});

test('同一落板同时撞击相邻两栋，空隙内的第三栋不受损',async t=>{
  function building(n,x) {
    const id='front/b'+n+'-v1';
    const part=(role,y,w,h)=>({...block(id+'/'+role+'/0',x,y,w,h),role});
    return [part('foundation',-.15,.5,.3),part('column',1,.1,2),part('beam',2.05,.6,.1)];
  }
  const left=building(1,-1.5),right=building(2,1.5),middle=building(3,0);
  const {rubble,game,step,world}=await scene(t,[...left,...right,...middle]);
  const load=world.buildingLoads.get('front/b3-v1');
  const ends=[-1.5,1.5].map(x=>block('front/b4-v1/roof/'+x,x,5,1,.4));
  const slab=rubble.spawn(ends,2,rest,rest);
  const events=[];
  for (let i=0;i<80 && !events.length;i++) {
    for (const hit of step()) if (game.crush(hit)) events.push(hit);
    game.step();
  }
  assert.equal(events.length,2);
  assert.equal(game.secondary,2);
  for (const [i,parts] of [left,right].entries()) {
    const id=parts[2].id;
    assert.ok(events.some(e=>e.id===id && e.source===ends[i].id && e.serial===slab.serial));
    assert.equal(world.cuts.get(id).length,1);
  }
  assert.equal(world.buildingLoads.get('front/b3-v1'),load);
  assert.ok(middle.every(p=>!world.cuts.has(p.id) && !world.missing.has(p.id)));
});

test('停稳后的多盒堆保留穿行缺口，射线、步行和实体数量一致',async t=>{
  const {world,rubble,physics,step}=await scene(t);
  const initial=physics.world.colliders.len();
  for (const y of [1,1.6]) {
    rubble.spawn([-1,1].map(x=>block('arch/'+y,x,y,.8,.4)),2,rest,rest);
  }
  for (let i=0;i<300 && !rubble.stable();i++) step();
  assert.ok(rubble.stable());
  assert.equal(world.debris.size,2);
  assert.equal(physics.world.colliders.len(),initial+4);
  const [lower,upper]=world.debris;
  assert.ok(lower.worldCenter.y<.21 && upper.worldCenter.y>.56 && upper.worldCenter.y<.61);
  const walk=locomotion(city,[],[],world.missing,undefined,world.surfaceIndex);
  walk.rubble(world.debris);
  for (const x of [-1,0,1]) {
    const player={...spawn(),x,y:0,z:-2,yaw:Math.PI};
    for (let i=0;i<80;i++) walk(player,0,1,.05,false,1/60);
    const hit=rubble.hit(new Vector3(x,.6,-2),new Vector3(0,0,1),4);
    if (x===0) {
      assert.equal(hit,undefined);
      assert.ok(player.z>1.9);
    } else {
      assert.equal(hit.piece,upper);
      assert.ok(player.z<-.3);
    }
  }
});
