import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4,Raycaster,Scene,Texture,Vector3} from 'three/webgpu';
import {Attachments,Blocks,Front} from '../src/game/assets/facadeGeometry.ts';
import {carve} from '../src/game/destruction/fracture.ts';
import {shopSigns} from '../src/game/rendering/signs.ts';
import {bladePart} from '../src/game/world/blade.ts';
import {tileBounds} from '../src/game/assets/facadeTextures.ts';

test('店招正面局部剥落，背面切削不擦字；脱落旋转后仍对齐，重建不残留',()=>{
  const scene = new Scene(), atlas = new Texture(), mounts = new Attachments();
  const batch = new Blocks(mounts), f = new Front(batch,-2,0,2,0);
  f.mount(2,3,()=>{
    f.box(2,3,0,4,1,.2,0x303030);
    f.panel(2,3,.105,3.8,.8,16);
  });
  batch.finish(scene,atlas);
  const [part] = mounts.fixtures;
  const world = {missing:new Set(),remnants:new Map(),debris:new Set()};
  const sync = shopSigns(scene,world,new Map([[part.id,part]]),mounts.signs,new Map(),atlas);
  const sample = (x,pose=new Matrix4())=>{
    scene.updateMatrixWorld();
    const ray = new Raycaster(new Vector3(x,3,1).applyMatrix4(pose),
      new Vector3(0,0,-1).transformDirection(pose),0,2);
    return ray.intersectObjects(scene.children).find(hit=>hit.object.material.map===atlas)?.uv;
  };
  const left = sample(-1), middle = sample(0), right = sample(1);
  const cut = {x:0,y:3,z:-.1,radius:.34,depth:.08,axis:'z'};
  mounts.sync(()=>null);
  world.remnants.set(part.id,carve(part,[cut]));
  sync();
  assert.ok(sample(0).distanceTo(middle)<1e-6);
  const boxes = carve(part,[{...cut,z:.1}]);
  world.remnants.set(part.id,boxes);
  sync();
  assert.equal(sample(0),undefined);
  assert.ok(sample(-1).distanceTo(left)<1e-6 && sample(1).distanceTo(right)<1e-6);
  const matrix = new Matrix4().makeRotationY(.9).setPosition(5,-2,3);
  world.missing.add(part.id);
  world.debris.add({boxes,matrix});
  sync();
  assert.equal(sample(-1),undefined);
  assert.ok(sample(-1,matrix).distanceTo(left)<1e-6);
  matrix.setPosition(6,-2,3);
  sync();
  assert.ok(sample(1,matrix).distanceTo(right)<1e-6);
  assert.equal(sample(0,matrix),undefined);
  world.debris.clear();
  world.missing.clear();
  world.remnants.clear();
  mounts.sync(()=>undefined);
  sync();
  assert.equal(scene.getObjectByName('店招残留字面'),undefined);
  assert.ok(sample(0).distanceTo(middle)<1e-6);
});

test('红色侧灯牌两面独立裁字，浅凿保留背面，旋转和贯穿后不再显示已脱落的原字面',()=>{
  const scene = new Scene(), atlas = new Texture(), part = bladePart;
  const world = {missing:new Set(),remnants:new Map(),debris:new Set()};
  const sync = shopSigns(scene,world,new Map([[part.id,part]]),new Map(),new Map(),atlas);
  function sample(side,dz,dy,pose=new Matrix4()) {
    scene.updateMatrixWorld();
    return new Raycaster(new Vector3(part.x+side,part.y+dy,part.z+dz).applyMatrix4(pose),
      new Vector3(-side,0,0).transformDirection(pose),0,2).intersectObjects(scene.children)[0]?.uv;
  }
  const [x,y,w,h] = tileBounds(13);
  function checkEdges(pose) {
    for (const side of [-1,1]) for (const dz of [-.38,.38]) {
      const uv = sample(side,dz,.21,pose);
      const u = (x+3+(w-6)*(.5-side*dz/part.depth))/2048;
      const v = 1-(y+3+(h-6)*(.5-.21/part.height))/2048;
      assert.ok(uv && Math.abs(uv.x-u)<1e-6 && Math.abs(uv.y-v)<1e-6);
    }
  }
  sync();
  assert.equal(scene.children.length,0);
  const cut = {x:part.x+part.width/2,y:part.y,z:part.z,radius:.2,depth:.08,axis:'x'};
  const boxes = carve(part,[cut]);
  world.remnants.set(part.id,boxes);
  sync();
  checkEdges();
  assert.equal(sample(1,0,0),undefined);
  assert.ok(sample(-1,0,0));
  world.missing.add(part.id);
  sync();
  assert.equal(scene.children.length,0);
  const matrix = new Matrix4().makeRotationZ(1.3).setPosition(5,2,3);
  const debris = {boxes,matrix};
  world.debris.add(debris);
  sync();
  checkEdges(matrix);
  assert.equal(sample(1,0,0,matrix),undefined);
  assert.ok(sample(-1,0,0,matrix));
  debris.boxes = carve(part,[{...cut,depth:.35}]);
  matrix.makeRotationY(.75).setPosition(-1,2.8,4);
  sync();
  checkEdges(matrix);
  for (const side of [-1,1]) assert.equal(sample(side,0,0,matrix),undefined);
  world.debris.clear();
  sync();
  assert.equal(scene.children.length,0);
});
