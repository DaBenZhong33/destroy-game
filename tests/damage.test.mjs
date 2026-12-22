import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cast, damage, hardness, strike } from '../src/game/destruction/damage.ts';
import { buildShell } from '../src/game/world/shell.ts';

const eye = { x: 0, y: 1.6, z: 0 }, forward = { x: 0, y: 0, z: 1 };
const box = (id, x, z, material = 'glass') => ({
  id, x, y: eye.y, z, width: 1, height: 1, depth: .1, material, kind: 'wall', color: 0,
});

test('射线取最近可见件，量程按米计算，平行、逆向与零方向均可处理', () => {
  const parts = [box('后', 0, 6), box('侧', 1, 1), box('前', 0, 3.05)];
  const missing = new Set();
  const hit = cast(parts, missing, eye, { ...forward, z: 4 }, 3);
  assert.equal(hit.part.id, '前');
  assert.equal(hit.distance, 3);
  assert.equal(hit.point.z, 3);
  assert.equal(cast(parts, missing, eye, forward, 2.99), undefined);
  assert.equal(cast(parts, missing, eye, { ...forward, z: 0 }, 3), undefined);
  missing.add('前');
  assert.deepEqual(strike(parts, missing, eye, forward, false), []);
  assert.equal(cast(parts, missing, eye, forward, 8).part.id, '后');
  assert.equal(cast(parts, missing, { ...eye, z: 7 }, { ...forward, z: -1 }, 3).part.id, '后');
});

test('六种材质按锤击次数破坏并记录最后落点，重复移除不会产生第二次变更', () => {
  for (const [material, limit] of Object.entries({ fabric: 1, glass: 2, wood: 3, brick: 4, concrete: 5, metal: 6 })) {
    assert.equal(hardness[material], limit);
    const parts = [box(material, 0, 2, material)], marks = new Map(), missing = new Set();
    for (let i = 1; i <= limit; i++) {
      const events = strike(parts, missing, { ...eye, x: i / 20 }, forward, false);
      assert.deepEqual(damage(parts, marks, missing, events), [material]);
      assert.equal(missing.has(material), i === limit);
      assert.equal(marks.get(material).amount, i);
      assert.equal(marks.get(material).point[0], i / 20);
    }
    assert.deepEqual(damage(parts, marks, missing, [marks.get(material)]), []);
    assert.deepEqual(strike(parts, missing, eye, forward, false), []);
  }
});

test('一次共振先判遮挡，中心更强，半径外、墙后和量程外不受损', () => {
  const parts = [box('前', 0, 4, 'fabric'), box('后', 0, 4.6), box('邻', 1, 4), box('远', 2.2, 4)];
  const missing = new Set(), marks = new Map();
  const events = strike(parts, missing, eye, forward, true);
  assert.deepEqual(events.map(m => m.id), ['前', '邻']);
  assert.ok(events[0].amount > events[1].amount);
  assert.deepEqual(damage(parts, marks, missing, events), ['前', '邻']);
  assert.equal(missing.has('前'), true);
  assert.equal(marks.has('后'), false);
  assert.equal(strike(parts, missing, eye, forward, true)[0].id, '后');
  assert.deepEqual(strike([box('远墙', 0, 8.1)], missing, eye, forward, true), []);
});

test('同一步的多个来源累计至硬度上限，未知编号与无效损伤不污染存档', () => {
  const parts = buildShell(), marks = new Map(), missing = new Set();
  const hit = { id: 'shell/east/pane/0', amount: .5, point: [-7.69, 1.5, 8.7] };
  const changed = damage(parts, marks, missing, [
    hit, { ...hit, amount: 8 }, { ...hit, id: '不存在' },
    { ...hit, id: 'shell/front', amount: NaN }, { ...hit, id: 'shell/back', amount: -1 },
  ]);
  assert.deepEqual(changed, [hit.id]);
  assert.deepEqual([...missing], [hit.id]);
  assert.deepEqual([...marks.values()], [{ ...hit, amount: 2 }]);
  hit.point[0] = 1;
  assert.equal(marks.get(hit.id).point[0], -7.69);
});
