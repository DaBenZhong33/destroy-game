import assert from 'node:assert/strict';
import { chunkIndex } from './chunks.mjs';
import { components } from './grid.mjs';

const width = 320;
const wall = Array.from({length: width ** 2}, (_, i) => ({
  x: i % width, y: Math.floor(i / width), z: 0, anchor: i < width
}));
const start = performance.now();
const cut = chunkIndex(wall);
console.log({ buildMs: performance.now() - start });

const remaining = new Set(wall);
function benchmark(label, batches, expectedBlocks, expectedGroups) {
  const times = [];
  for (const batch of batches) {
    for (const c of batch) assert.ok(remaining.delete(c));
    const t = performance.now();
    const { rebuilt, groups } = cut(batch);
    times.push(performance.now() - t);
    assert.equal(rebuilt, expectedBlocks);
    assert.equal(groups.reduce((sum, g) => sum + g.count, 0), remaining.size);
    assert.equal(groups.filter(g => g.anchored).length, 1);
  }
  const reference = performance.now();
  const full = components(remaining);
  const fullMs = performance.now() - reference;
  assert.equal(full.length, expectedGroups);
  const ids = new Map();
  full.forEach((group, i) => group.forEach(cell => ids.set(cell, i)));
  const { groups } = cut();
  assert.equal(groups.length, full.length);
  for (const group of groups) {
    const i = ids.get(group.parts[0][0]);
    assert.equal(group.count, full[i].length);
    for (const part of group.parts) for (const cell of part) assert.equal(ids.get(cell), i);
  }
  times.sort((a,b) => a - b);
  const middle = (times.length - 1) / 2;
  const medianMs = (times[Math.floor(middle)] + times[Math.ceil(middle)]) / 2;
  console.log({ label, samples: times.length, medianMs,
    p95Ms: times[Math.ceil(times.length * .95) - 1], finalFullMs: fullMs });
}

benchmark('point', Array.from({length: 100}, (_, i) => [wall[width * 8 + i * 3]]), 1, 1);
benchmark('row', Array.from({length: 20}, (_, i) => {
  const y = 15 + i * 16;
  return wall.slice(y * width, (y + 1) * width);
}), 20, 20);
