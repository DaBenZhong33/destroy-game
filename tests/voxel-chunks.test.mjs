import test from 'node:test';
import assert from 'node:assert/strict';
import { components } from '../scripts/voxel/grid.mjs';
import { chunkIndex } from '../scripts/voxel/chunks.mjs';

function check(cells, size) {
  const cut = chunkIndex(cells, size);
  const ids = new Map(cells.map((cell, i) => [cell, i]));
  const remaining = new Set(cells);
  const signature = (group, anchored) => [
    anchored, group.map(c => ids.get(c)).sort((a, b) => a - b)
  ];
  const order = (a, b) => a[1][0] - b[1][0];
  return (removed = []) => {
    for (const c of removed) remaining.delete(c);
    const result = cut(removed);
    const actual = result.groups.map(g => {
      const group = g.parts.flat();
      assert.equal(group.length, g.count);
      return signature(group, g.anchored);
    });
    const expected = components(remaining).map(g => signature(g, g.some(c => c.anchor)));
    assert.deepEqual(actual.sort(order), expected.sort(order));
    return result;
  };
}

test('跨块绕行、最后连接、重复切削和空块回收', () => {
  const ring = [];
  for (let x = -6; x <= 6; x++) {
    for (let y = 0; y <= 6; y++) {
      if (Math.abs(x) === 6 || y === 0 || y === 6)
        ring.push({ x, y, z: 0, anchor: x === -6 });
    }
  }
  const run = check(ring, 3);
  const [top, bottom] = ring.filter(c => c.x === 0);
  assert.equal(run([top]).groups.length, 1);
  assert.equal(run([top]).rebuilt, 0);
  assert.equal(run([bottom]).groups.filter(g => !g.anchored).length, 1);
  assert.equal(run(ring).groups.length, 0);
});

test('三维负坐标、多块同时删除：逐格比对全量分组与锚定', () => {
  let state = 13847;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  }
  const cells = [];
  for (let x = -6; x <= 6; x++)
    for (let y = -5; y <= 5; y++)
      for (let z = -4; z <= 4; z++)
        if (random() < .65) cells.push({ x, y, z, anchor: y === -5 });
  const runs = [1, 3, 8, 16].map(size => check(cells, size));
  for (const run of runs) run();
  while (cells.length) {
    const batch = [];
    while (cells.length && batch.length < 17)
      batch.push(...cells.splice(Math.floor(random() * cells.length), 1));
    for (const run of runs) run(batch);
  }
});
