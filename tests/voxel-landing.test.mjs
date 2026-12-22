import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4, Scene, Vector3} from 'three/webgpu';
import {voxels} from '../src/game/effects/voxels.ts';
import {WorldState,blueprint} from '../src/game/world/state.ts';
import {buildApartment,stairs} from '../src/game/world/apartment.ts';
import {carve} from '../src/game/destruction/fracture.ts';

test('高处碎块按实际路面而非部件名称落地，指定落点不受影响，停稳时面贴地', () => {
  const scene = new Scene();
  let samples = 0;
  const blocks = voxels(scene, x => {
    samples++;
    return x > 0 ? .15 : 0;
  });
  const list = [
    ['front/101/side', 'brick', 6, .15],
    ['prop/tree:1/top', 'wood', -6, 0],
    ['prop/car:taxi/door', 'metal', 6, .15],
    ['120/lobby/east', 'brick', -6, 0],
    ['prop/custom/panel', 'metal', 6, .64],
  ];
  for (const [id,material,x] of list) {
    const part = {id,material,kind:'fixture',color:0xaaaaaa};
    const cut = {x,y:5,z:2,radius:.3};
    const cell = {width:.1,height:.05,depth:.1};
    if (id==='prop/custom/panel') cell.floor=.64;
    blocks.emit(part,cut,new Vector3(0,0,1),x,5,2,cell);
  }
  assert.equal(samples,0);
  for (let i=0;i<240;i++) blocks.tick(1/60);
  assert.ok(samples>0);
  const mesh = scene.getObjectByName('破口散块'), matrix = new Matrix4();
  assert.equal(mesh.count,list.length);
  for (const [i,[id,,,floor]] of list.entries()) {
    mesh.getMatrixAt(i,matrix);
    const e=matrix.elements, heights=[Math.abs(e[1]),Math.abs(e[5]),Math.abs(e[9])];
    assert.equal(heights.filter(h=>h>1e-6).length,1,id);
    assert.ok(Math.abs(e[13]-.5*Math.max(...heights)-floor)<1e-6,id);
  }
  const before = samples;
  blocks.tick(.5);
  assert.equal(samples,before);
});

test('二楼完整、局部掏穿、整面移除，楼梯、室外、天花板下的散块落在实际支撑面', () => {
  const parts=buildApartment();
  const world=new WorldState(blueprint({buildings:[],sidewalks:[],curbs:[]},[],parts));
  const scene=new Scene(), blocks=voxels(scene,world.ground.bind(world),()=>world.surfaces);
  const mesh=scene.getObjectByName('破口散块'), matrix=new Matrix4();
  const slab=parts.find(p=>p.id==='120/slab/2a');
  const drop=(x,z,y=5,up=false)=>{
    const part={id:'120/wall',kind:'wall',material:'brick',color:0xc47756};
    const cut={x,y,z,radius:.075,depth:.05,single:true};
    blocks.emit(part,cut,new Vector3(0,up?-1:1,0),x,y,z,{width:.1,height:.1,depth:.1});
  };
  const tick=()=>{ for (let i=0;i<120;i++) blocks.tick(1/60); };
  const bottom=i=>{
    mesh.getMatrixAt(i,matrix);
    const e=matrix.elements;
    return e[13]-.5*(Math.abs(e[1])+Math.abs(e[5])+Math.abs(e[9]));
  };
  const check=(i,y)=>assert.ok(Math.abs(bottom(i)-y)<1e-5,`碎块 ${i} 落在 ${bottom(i)}，预期 ${y}`);
  drop(-10,12);
  drop(-12,12);
  drop(-5,12);
  drop(stairs.x,stairs.start+stairs.tread*.5);
  drop(-10,12,3.69,true);
  for (let i=0;i<12;i++) {
    blocks.tick(1/60);
    assert.ok(bottom(4)<3.77);
  }
  tick();
  check(0,3.95);
  check(1,3.95);
  check(2,0);
  check(3,.15+stairs.rise);
  check(4,.15);
  const rest=carve(slab,[{x:-10,y:3.95,z:12,radius:.6}]);
  world.remnants.set(slab.id,rest);
  world.surfaces=parts.flatMap(p=>p===slab?rest:[p]);
  drop(-10,12);
  tick();
  check(0,.15);
  check(1,3.95);
  check(5,.15);
  world.missing.add(slab.id);
  world.surfaces=parts.filter(p=>p!==slab);
  tick();
  check(1,.15);
});
