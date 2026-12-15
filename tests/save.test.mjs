import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSnapshot } from '../src/game/persistence/snapshot.ts';

const sample = {
  version: 1, scene: 'orchard-1',
  player: { x: -11.4, y: .15, z: 7.1, yaw: -4.6, pitch: .21 },
  damage: [{ id: '120/window', amount: .5, point: [-12.2, 1.72, 7.71] }],
  sign: { detached: false, held: false, sleeping: true, x: -8.02, y: 4.5, z: 6.77, qx: 0, qy: 0, qz: 0, qw: 1 },
};
const valid = value => validateSnapshot(value, id => id === '120/window');

test('挂载或落地的侧招、玩家和损伤可经 JSON 往返', () => {
  const fallen = structuredClone(sample);
  Object.assign(fallen.sign, { detached: true, x: -8.4, y: .27, z: 5.41, qz: Math.SQRT1_2, qw: Math.SQRT1_2 });
  for (const snapshot of [sample, fallen, { ...sample, damage: [] }]) {
    const restored = JSON.parse(JSON.stringify(snapshot));
    assert.ok(valid(restored));
    assert.deepEqual(restored, snapshot);
  }
});

test('不接受异版、缺字段、无效坐标、空中或姿态损坏的侧招', () => {
  for (const change of [
    { version: 2 }, { scene: 'orchard-2' }, { player: null }, { damage: {} }, { sign: [] },
    ...[{ pitch: 7 }, { x: 45 }, { z: Infinity }, { yaw: NaN }, { y: null }].map(p => ({ player: { ...sample.player, ...p } })),
    ...[{ x: 0 }, { held: true }, { sleeping: false }, { detached: true, qw: 0 }, { qx: NaN },
      { detached: true, x: 30, z: 30 }, { detached: true, y: '0' }].map(s => ({ sign: { ...sample.sign, ...s } })),
  ]) assert.equal(valid({ ...sample, ...change }), false, JSON.stringify(change));
  for (const broken of [null, [], '', undefined]) assert.equal(valid(broken), false);
});

test('不接受未知或重复编号、越界损伤及非法击中点', () => {
  const [entry] = sample.damage;
  for (const item of [{ id: '不存在' }, { amount: -1 }, { amount: 0 }, { amount: 7 }, { amount: NaN },
    { point: [] }, { point: [0, 1, Infinity] }, { point: [0, null, 2] }, { point: [101, 1, 0] }]) {
    assert.equal(valid({ ...sample, damage: [{ ...entry, ...item }] }), false);
  }
  assert.equal(valid({ ...sample, damage: [entry, { ...entry }] }), false);
});
