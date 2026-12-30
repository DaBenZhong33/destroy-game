import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSnapshot, validateSnapshot } from '../src/game/persistence/snapshot.ts';
import { WorldState, blueprint } from '../src/game/world/state.ts';
import { collapse } from '../src/game/destruction/collapse.ts';

const sample = {
  version:3, scene: 'orchard-1',
  player: { x: -11.4, y: .15, z: 7.1, yaw: -4.6, pitch: .21 },
  damage: [{ id: '120/window', amount: .5, point: [-12.2, 1.72, 7.71] }],
  cuts: [{id: '120/window', x: -12.2, y: 1.72, z: 7.71, radius: .57}],
  failed: [2, 23], stress: Array(24).fill(1.5),
  rubble: [{
    x: -12, y: .5, z: 6, qx: 0, qy: 0, qz: Math.SQRT1_2, qw: Math.SQRT1_2, level: 1,
    boxes: [-12.4, -12].map(x => ({id: '120/window', x, y: 1.72, z: 7.71, width: .4, height: .8, depth: .2})),
  }],
  sign: { detached: false, held: false, sleeping: true, x: -8.02, y: 4.5, z: 6.77, qx: 0, qy: 0, qz: 0, qw: 1 },
};
const valid = value => validateSnapshot(value, id => id === '120/window');

test('薄层切口只用于地面并要求有效进深，仍接受未标薄层的旧切口',()=>{
  const cut = {...sample.cuts[0],id:'road/1/a',axis:'y',depth:.025,thin:true};
  const accepts = patch => validateSnapshot({...sample,cuts:[{...cut,...patch}]},()=>true);
  for (const patch of [{},{id:'120/slab/ground@1'},{id:'shell/threshold@2'},{thin:undefined}]) assert.ok(accepts(patch));
  for (const patch of [{thin:1},{id:'120/window'},{id:'120/slab/2a@12'},{depth:undefined}]) assert.ok(!accepts(patch));
});

test('局部脱落后存档中的实心盒优先于原网格的旧切口，缺省保留盒的旧档仍重放切口', () => {
  const id = '120/window';
  const part = {id,kind:'fixture',material:'wood',x:0,y:1,z:0,width:.1,height:.1,depth:.1};
  const world = new WorldState(blueprint({buildings:[],sidewalks:[],curbs:[]},[],[part]));
  const noop = () => {};
  const game = collapse(world,{parts:new Map([[id,part]]),effects:{reset:noop}},
    {restore:noop,rubble:{reset:noop}});
  const save = {...sample,damage:[],rubble:[],failed:[],cuts:[{id,x:0,y:1,z:0,radius:.1,depth:.1,axis:'z'}]};
  const remnant = {x:.04,y:1,z:0,width:.02,height:.1,depth:.1};
  for (const retained of [undefined, [{id,boxes:[remnant]}], [{id,boxes:[]}]]) {
    const value = {...save,retained};
    assert.ok(valid(value));
    game.restore(value);
    const present = !!retained?.[0].boxes.length;
    assert.equal(world.missing.has(id),!present);
    assert.deepEqual(world.surfaces,present ? [{...part,...remnant}] : []);
    assert.equal(world.cuts.get(id).length,1);
  }
});

test('二版旧残骸不要求寿命字段，新档拒绝无效寿命与阻尼组合', () => {
  const check = b => valid({...sample,rubble:[{...sample.rubble[0],...b}]});
  for (const b of [{},{age:0},{age:119},{age:120,damped:true}]) assert.ok(check(b));
  for (const b of [{age:1.1},{age:121},{age:-1},{damped:true},{age:120,damped:'true'}]) assert.equal(check(b),false);
});

for (const id of ['shell/canopy','decor/301']) {
test(`读取旧街区档移除 ${id} 占位，保留混合残骸中其他物体的世界位置`, () => {
  const known = key => key === '120/window';
  const old = structuredClone(sample);
  old.damage.push({...old.damage[0],id});
  old.cuts.push({...old.cuts[0],id});
  const [body] = old.rubble;
  const pane = {...body.boxes[1],x:-10,id};
  old.retained = [{id,boxes:[pane]},{id:'120/window',boxes:[]}];
  old.rubble.push({...body,boxes:[pane]});
  body.boxes.push(pane);
  const before = structuredClone(old);
  const next = readSnapshot(old,known);
  assert.ok(valid(next));
  assert.deepEqual(next.damage,sample.damage);
  assert.deepEqual(next.cuts,sample.cuts);
  assert.deepEqual(next.retained,[old.retained[1]]);
  assert.equal(next.rubble.length,1);
  assert.deepEqual(next.rubble[0].boxes,sample.rubble[0].boxes);
  // 本地包围盒中心向负 x 移动一米；绕 z 旋转 90 度后沿世界负 y 平移。
  assert.ok(Math.abs(next.rubble[0].x-body.x)<1e-8);
  assert.ok(Math.abs(next.rubble[0].y-body.y+1)<1e-8);
  assert.deepEqual(old,before);
  assert.equal(readSnapshot(next,known),next);
});
}

test('旧水塔重复支架和玻璃棚同时迁移，不清除水塔本体的损伤', () => {
  const known = key => key === '120/window' || key === '120/tower';
  const tower = {...sample.cuts[0],id:'120/tower',x:-11,y:9.5,z:10};
  const cuts = [tower,{...tower,id:'decor/301'},{...sample.cuts[0],id:'shell/canopy'}];
  assert.deepEqual(readSnapshot({...sample,cuts},known),{...sample,cuts:[tower]});
  assert.equal(readSnapshot({...sample,cuts:[{...cuts[1],radius:-1}]},known),undefined);
});

test('兼容玻璃棚旧档不放过无效记录、未知部件或其他场景', () => {
  const known = key => key === '120/window';
  const cut = {...sample.cuts[0],id:'shell/canopy'};
  const old = {...sample,cuts:[cut]};
  assert.deepEqual(readSnapshot(old,known),{...sample,cuts:[]});
  assert.equal(readSnapshot({...old,cuts:[{...cut,radius:-1}]},known),undefined);
  assert.equal(readSnapshot({...old,cuts:[cut,{...cut,id:'未知'}]},known),undefined);
  const workshop = {...old,scene:'workshop',model:'asset'};
  assert.equal(readSnapshot(workshop,known,'asset'),undefined);
  assert.equal(readSnapshot(workshop,()=>true,'asset'),workshop);
});

test('旧档可省略局部支承，新档区分整件脱落与部分保留且拒绝无效保留盒', () => {
  const entry = {id:'120/window', boxes:sample.rubble[0].boxes};
  assert.ok(valid(sample));
  for (const boxes of [[], entry.boxes]) assert.ok(valid({...sample,retained:[{...entry,boxes}]}));
  for (const retained of [null,[entry,entry],[{...entry,id:'未知'}],[{...entry,boxes:null}],
    ...[{width:0},{height:NaN},{z:Infinity},{x:-46},{y:17}].map(b=>[
      {...entry,boxes:[{...entry.boxes[0],...b}]}])]) assert.equal(valid({...sample,retained}),false);
});

test('二版存档可往返侧招、损伤、分区状态和同一原件切出的多盒残骸', () => {
  const fallen = structuredClone(sample);
  Object.assign(fallen.sign, { detached: true, x: -8.4, y: .27, z: 5.41, qz: Math.SQRT1_2, qw: Math.SQRT1_2 });
  for (const snapshot of [sample, fallen, { ...sample, cuts: [], damage: [], failed: [], rubble: [] }]) {
    const restored = JSON.parse(JSON.stringify(snapshot));
    assert.ok(valid(restored));
    assert.deepEqual(restored, snapshot);
  }
});

test('不接受异版、缺字段、无效坐标、空中或姿态损坏的侧招', () => {
  for (const change of [
    { version: 1 }, { version: 2 }, { version: 4 }, { scene: 'orchard-2' }, { player: null }, { damage: {} }, { sign: [] },
    ...[{ pitch: 7 }, { x: 45 }, { z: Infinity }, { yaw: NaN }, { y: null }].map(p => ({ player: { ...sample.player, ...p } })),
    ...[{ x: 0 }, { held: true }, { sleeping: false }, { detached: true, qw: 0 }, { qx: NaN },
      { detached: true, x: 30, z: 30 }, { detached: true, y: '0' }].map(s => ({ sign: { ...sample.sign, ...s } })),
  ]) assert.equal(valid({ ...sample, ...change }), false, JSON.stringify(change));
  for (const broken of [null, [], '', undefined]) assert.equal(valid(broken), false);
});

test('拒绝异常切口、分区编号、应力及损坏的残骸尺寸和姿态', () => {
  const [cut] = sample.cuts, [body] = sample.rubble, [box] = body.boxes;
  for (const change of [
    {cuts: null}, {failed: [0, 0]}, {failed: [24]}, {failed: [.5]}, {stress: Array(23).fill(0)},
    {stress: Array(24).fill(101)}, {stress: Array(24).fill(-1)}, {stress: new Array(24)},
    {rubble: null}, {rubble: Array(1025).fill(body)},
    ...[{id: '未知'}, {x: Infinity}, {z: -100}, {radius: 0}, {radius: 9}, {axis:'y'}, {depth:.1},
      {depth:.1,axis:'q'}, {axis:'x',depth:NaN}, {axis:'z',depth:-1}].map(c => ({cuts: [{...cut, ...c}]})),
    ...[{boxes: []}, {boxes: Array(12001).fill(box)}, {qx: 1}, {qw: 0}, {y: NaN}, {level: .5}, {level: 5}]
      .map(b => ({rubble: [{...body, ...b}]})),
    ...[{id: '未知'}, {x: NaN}, {width: -1}, {height: 0}, {depth: null}, {depth: 21}]
      .map(b => ({rubble: [{...body, boxes: [{...box, ...b}]}]})),
  ]) assert.equal(valid({...sample, ...change}), false);
});

test('不接受未知或重复编号、越界损伤及非法击中点', () => {
  const [entry] = sample.damage;
  for (const item of [{ id: '不存在' }, { amount: -1 }, { amount: 0 }, { amount: 7 }, { amount: NaN },
    { point: [] }, { point: [0, 1, Infinity] }, { point: [0, null, 2] }, { point: [101, 1, 0] }]) {
    assert.equal(valid({ ...sample, damage: [{ ...entry, ...item }] }), false);
  }
  assert.equal(valid({ ...sample, damage: [entry, { ...entry }] }), false);
});
