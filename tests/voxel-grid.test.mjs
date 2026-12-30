import assert from 'node:assert/strict';
import test from 'node:test';
import { components, linkedComponents } from '../scripts/voxel/grid.mjs';

const cell = (x, y, z) => ({ x, y, z });

test('六面按负向再正向广度遍历，拒绝连接后可绕行', () => {
  const cells = [
    cell(0, 0, 0), cell(0, 0, 1), cell(1, 0, 0), cell(0, 1, 0),
    cell(0, 0, -1), cell(0, -1, 0), cell(-1, 0, 0), cell(-1, -1, 0),
    cell(1, 1, 1)
  ];
  const calls = [];
  const groups = linkedComponents(cells.values(), (a, b) => {
    calls.push([cells.indexOf(a), cells.indexOf(b)]);
    return a !== cells[0] || (b !== cells[6] && b !== cells[3]);
  });
  assert.deepEqual(calls, [[0, 6], [0, 5], [0, 4], [0, 2], [0, 3], [0, 1], [5, 7], [7, 6]]);
  assert.deepEqual(groups.map(g => g.map(c => cells.indexOf(c))), [[0, 5, 4, 2, 1, 7, 6], [3], [8]]);
});

test('整数键边界两侧相邻、不跨行串接，安全整数极值不丢精度', () => {
  const max = Number.MAX_SAFE_INTEGER;
  const expected = [
    [cell(0, 0, 511), cell(0, 0, 512)],
    [cell(0, 1, -512), cell(0, 1, -513)],
    [cell(0, 511, 0), cell(0, 512, 0)],
    [cell(1, -512, 0), cell(1, -513, 0)],
    [cell(511, 0, 0), cell(512, 0, 0)],
    [cell(-512, 0, 0), cell(-513, 0, 0)],
    [cell(max, -max, max), cell(max - 1, -max, max)],
    [cell(max, -max, max - 2)]
  ];
  assert.deepEqual(components(expected.flat().values()), expected);
});

test('非法格和重复格继续报错，重复格显示原始坐标', () => {
  for (const n of [0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => components([cell(0, n, 0)]), /Off-grid cell/);
  }
  for (const x of [-2, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => components([cell(x, 0, 0), cell(x, -0, 0)]), {
      message: `Overlapping cells: ${x},0,0`
    });
  }
});
