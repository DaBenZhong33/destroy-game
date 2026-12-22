import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three/webgpu';
import {cast} from '../src/game/destruction/damage.ts';
import {resolveTarget} from '../src/game/gameplay/target.ts';
import {locomotion} from '../src/game/gameplay/locomotion.ts';
import {WorldState,blueprint} from '../src/game/world/state.ts';

const city={buildings:[],sidewalks:[],curbs:[]};
const noDebris={hit:()=>undefined};
const box=(id,x,z,width=1)=>({id,x,y:1,z,width,height:2,depth:.1,kind:'fixture',material:'wood',color:0});
const state=parts=>new WorldState(blueprint(city,[],parts));

test('同一处开孔同步更新射线和步行碰撞，远处分块与上一次快照保持原样',()=>{
  const wall=box('panel',-2,-2,5), back=box('back',-2,-.5), far=box('far',10,10);
  const world=state([wall,back,far]);
  const walk=locomotion(city,[],world.blueprint.parts,world.missing,undefined,world.surfaceIndex);
  const aim=()=>resolveTarget(world,noDebris,new Vector3(-2,1,-3),new Vector3(0,0,4),0);
  const atWall=()=>walk.safe({x:-2,y:0,z:-2});
  const old=world.surfaces, local=world.surfaceIndex.at(10,10);
  assert.equal(aim().part,wall);
  assert.equal(atWall(),false);
  const pieces=[box('panel',-3.5,-2,2),box('panel',-.5,-2,2)];
  world.remnants.set(wall.id,pieces);
  world.refreshSurfaces([wall.id]);
  assert.equal(aim().part,back);
  assert.ok(atWall());
  assert.deepEqual(world.surfaces,[...pieces,back,far]);
  world.missing.add(back.id);
  world.refreshSurfaces([back.id]);
  assert.equal(aim(),undefined);
  assert.equal(world.surfaceIndex.at(10,10),local);
  assert.deepEqual(old,[wall,back,far]);
  world.reset();
  assert.equal(aim().part,wall);
  assert.equal(atWall(),false);
  assert.deepEqual(world.surfaces,old);
});

test('分格射线等同全量检测；共振跨格大件只处理一次，保持蓝图次序',()=>{
  const parts=Array.from({length:350},(_,i)=>box(String(i),i%25-12,Math.floor(i/25)-7,i%17===0?6:1));
  const world=state(parts);
  for (let i=0;i<350;i+=9) world.missing.add(String(i));
  world.refreshSurfaces(world.missing);
  assert.deepEqual(world.surfaces,parts.filter(p=>!world.missing.has(p.id)));
  const origin=new Vector3(-1.95,1,-1.95);
  for(let i=0;i<180;i++) {
    const dir=new Vector3(Math.sin(i),.05,Math.cos(i));
    const expected=cast(world.surfaces,world.missing,origin,dir,8);
    const got=resolveTarget(world,noDebris,origin,dir,1);
    assert.equal(got?.part,expected?.part);
    if (got) assert.ok(Math.abs(got.distance-expected.distance)<1e-8);
  }
  const nearby=world.surfaceIndex.nearby(origin,2);
  assert.ok(nearby.length<parts.length);
  assert.deepEqual(nearby,parts.filter(p=>nearby.includes(p)));
  for (const p of parts) if (Math.abs(origin.x-p.x)<=p.width/2+2 && Math.abs(origin.z-p.z)<=p.depth/2+2)
    assert.ok(nearby.includes(p));
});
