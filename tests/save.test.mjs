import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSnapshot } from '../src/game/persistence/snapshot.ts';

const sample = {
  version: 2, scene: 'orchard-1',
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
    { version: 1 }, { version: 3 }, { scene: 'orchard-2' }, { player: null }, { damage: {} }, { sign: [] },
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
