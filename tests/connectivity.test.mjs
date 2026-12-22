import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connected, separate } from '../src/game/destruction/connectivity.ts';
import { carve, chiselCut } from '../src/game/destruction/fracture.ts';
import { collapse } from '../src/game/destruction/collapse.ts';
import { WorldState, blueprint } from '../src/game/world/state.ts';
import { Vector3 } from 'three/webgpu';

const box = (x, y, z, width = 1, height = 1, depth = 1) =>
  Object.freeze({ id: '隔墙', kind: 'wall', material: 'brick', color: 0x915544,
    x, y, z, width, height, depth });

test('共面只连有面积的邻块，棱、顶点和真实缝隙不能连接', () => {
  const a = box(0, 0, 0);
  assert.deepEqual(connected([]), []);
  assert.deepEqual(connected([a]), [[a]]);
  for (const b of [box(0, 1, 1), box(1, 1, 0), box(-1, 0, 1), box(1, 1, 1), box(1.0001, 0, 0)]) {
    assert.deepEqual(connected([a, b]), [[a], [b]]);
  }
});

test('薄层在三个方向连接大小不同的盒，切断后按原顺序拆成独立残骸', () => {
  const base = box(-1, 0, 0, 3);
  const bridge = box(.6, 0, 0, .2, .1, .04);
  const side = box(.6, .55, .2, .1);
  const end = box(.6, .6, 1.2 + 1e-10);
  const boxes = Object.freeze([end, base, side, bridge]);
  assert.deepEqual(connected(boxes), [[end, base, side, bridge]]);
  assert.deepEqual(connected([end, base, side]), [[end, side], [base]]);
});

test('沿墙凿一圈，背层未断不掉，凿穿后剥离中心，读档重放保留孔洞',()=>{
  const panel = box(0,0,0,3,3,.2);
  const ring = [];
  for(let i=-.6;i<.61;i+=.2) for(const s of [-.6,.6]) {
    for(const [x,y] of [[i,s],[s,i]]) {
      ring.push(chiselCut(panel,{x,y,z:-.1},{x:0,y:0,z:1}));
    }
  }
  assert.equal(separate(panel,carve(panel,ring)).loose.length,0);
  const cuts = [...ring,...ring.map(c=>({...c,z:.1}))];
  const {fixed,loose} = separate(panel,carve(panel,cuts));
  assert.equal(loose.length,1);
  const center = b=>Math.abs(b.x)<=b.width/2 && Math.abs(b.y)<=b.height/2;
  assert.ok(loose[0].some(center));
  assert.ok(!fixed.some(center));
  assert.deepEqual(separate(panel,carve(panel,JSON.parse(JSON.stringify(cuts)))).fixed,fixed);
});

test('已有 490 件残骸时整圈凿穿仍生成一次实体，继续敲和重开不补回',()=>{
  const panel = box(-15,2,10,3,3,.2);
  const world = new WorldState(blueprint({buildings:[],sidewalks:[],curbs:[]},[],[panel]));
  const pieces = [];
  const noop = ()=>{};
  const building = collapse(world,{
    parts:new Map([[panel.id,panel]]),effects:{burst:noop,blocks:{emit:noop},reset:noop},
  },{remove:noop,replace:noop,restore:noop,rubble:{hit:noop,reset:noop,wakeAt:noop,spawn:boxes=>pieces.push(boxes)}});
  for (let i=0;i<490;i++) world.debris.add({serial:i});
  function hammer(x,y) {
    const eye = new Vector3(panel.x+x,panel.y+y,9);
    building.strike(eye,new Vector3(0,0,1),false);
    building.step(0);
  }
  function trace() {
    for(let i=-.6;i<.61;i+=.2) {
      hammer(i,.6); hammer(i,-.6); hammer(.6,i); hammer(-.6,i);
    }
  }
  const center = b=>Math.abs(b.x-panel.x)<=b.width/2 && Math.abs(b.y-panel.y)<=b.height/2;
  trace();
  assert.ok(world.surfaces.some(center));
  assert.ok(!pieces.some(chunk=>chunk.some(center)));
  trace();
  assert.equal(pieces.filter(chunk=>chunk.some(center)).length,1);
  assert.ok(!world.surfaces.some(center));
  const count = pieces.length;
  const hits = world.cuts.get(panel.id).length;
  trace();
  assert.equal(world.cuts.get(panel.id).length,hits);
  assert.equal(pieces.length,count);
  hammer(1.2,1.2);
  const saved = world.surfaces;
  building.restore({damage:[],cuts:world.cuts.get(panel.id).map(c=>({...c,id:panel.id})),
    failed:[],stress:[...world.supports.stress],rubble:[]});
  assert.deepEqual(world.surfaces,saved);
  hammer(1.2,1.2);
  assert.equal(pieces.length,count);
  assert.ok(!world.surfaces.some(center));
});
