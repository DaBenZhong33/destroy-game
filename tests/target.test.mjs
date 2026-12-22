import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three/webgpu';
import R from '@dimforge/rapier3d-compat';
import {resolveTarget} from '../src/game/gameplay/target.ts';
import {createRubble} from '../src/game/physics/rubble.ts';
import {bladePart} from '../src/game/world/blade.ts';

const eye = new Vector3(), ray = new Vector3(0,0,2);
const part = (id,d) => ({...bladePart,id,x:0,y:0,z:d+.5,width:1,height:1,depth:1});
const world = (...surfaces) => ({surfaces,missing:new Set(),debris:new Set(),blueprint:{parts:surfaces}});
const noDebris = {hit:()=>undefined};

test('各工具只认射程内首个实体，保护件挡射线且不提示',()=>{
  for (const [tool,range] of [3,8,6].entries()) {
    const p = part(bladePart.id,range);
    const w = world(p);
    const aim = ()=>resolveTarget(w,noDebris,eye,ray,tool);
    assert.equal(aim().distance,range);
    assert.ok(aim().allowed);
    p.z+=.001;
    assert.equal(aim(),undefined);
    p.z-=.25;
    w.surfaces.push({...part('guard',1.3),protected:true});
    assert.equal(aim().part.id,'guard');
    assert.equal(aim().allowed,false);
    assert.equal(aim().point.z,1.3);
  }
});

test('同距按独立牌、残骸、固定件和稳定编号选取，超大残骸不能透抓',async t=>{
  await R.init();
  const physics = new R.World(eye);
  t.after(()=>physics.free());
  const w = world(part('z',2),part('a',2));
  const rubble = createRubble(w,physics,()=>{});
  const aim = ()=>resolveTarget(w,rubble,eye,ray,2);
  assert.equal(aim().part.id,'a');
  w.surfaces.reverse();
  assert.equal(aim().part.id,'a');
  const first = rubble.spawn([part('z',2)],0,eye,eye);
  const next = rubble.spawn([part('a',2)],0,eye,eye);
  assert.equal(aim().piece,next);
  w.debris.delete(first);
  w.debris.add(first);
  assert.equal(aim().piece,next);
  w.sign = {detached:true,x:0,y:0,z:2+bladePart.depth/2,qx:0,qy:0,qz:0,qw:1};
  assert.equal(aim().kind,'blade');
  const blocker = rubble.spawn([{...part('big',1),width:3}],0,eye,eye);
  assert.equal(aim().piece,blocker);
  assert.equal(aim().allowed,false);
  assert.equal(aim().canDamage,true);
  assert.equal(resolveTarget(w,rubble,eye,eye,0),undefined);
});
