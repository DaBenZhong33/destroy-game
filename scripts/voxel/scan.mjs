import assert from 'node:assert/strict';
import { components } from './grid.mjs';

for (const n of [32, 100, 320]) {
  const wall = Array.from({ length: n * n }, (_, i) => ({
    x: i % n, y: Math.floor(i / n), z: 0
  }));
  components(wall);
  const times = Array.from({ length: 5 }, () => {
    const start = performance.now();
    const groups = components(wall);
    const elapsed = performance.now() - start;
    assert.equal(groups.length, 1);
    assert.equal(groups[0].length, wall.length);
    return elapsed;
  });
  console.log({ cells: wall.length, medianMs: times.sort((a,b) => a - b)[2] });
}
