import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApartment } from '../src/game/world/apartment.ts';
import { buildShell } from '../src/game/world/shell.ts';
import { installWindows, openWindows } from '../src/game/world/windows.ts';
import { partition } from '../src/game/destruction/structure.ts';
import { cast } from '../src/game/destruction/damage.ts';
import { carve } from '../src/game/destruction/fracture.ts';

const original = partition([...buildShell(), ...buildApartment()]);
const parts = installWindows(original);
const surfaces = parts.flatMap(openWindows);
const windows = parts.filter(p => p.id.startsWith('shell/window/'));
const panes = windows.filter(p => p.material === 'glass');
const volume = boxes => boxes.reduce((v, b) => v + b.width*b.height*b.depth, 0);

test('四面新窗保留原墙号、上下两片玻璃和独立结构，洞口跨分区仅扣一次', () => {
  assert.deepEqual(parts.slice(0, original.length), original);
  assert.equal(new Set(parts.map(p => p.id)).size, parts.length);
  assert.equal(panes.length, 66);
  assert.equal(windows.length, 33 * 8);
  for (const face of ['front','back','west','east']) {
    assert.ok(panes.some(p => p.id.startsWith('shell/window/'+face+'/') && p.y > 4));
  }
  assert.ok(Math.abs(volume(parts)-volume(surfaces)-33*1.12*2.08*.2) < 1e-6);
  assert.deepEqual(surfaces.flatMap(openWindows), surfaces);
});

test('每片玻璃前后均可命中，移除后内外打通，保留另一半玻璃及窗框', () => {
  for (const pane of panes) {
    const axis = pane.width < pane.depth ? 'x' : 'z';
    const along = axis === 'x' ? 'z' : 'x';
    for (const s of [-1, 1]) {
      const dir = {x:0,y:0,z:0,[axis]:s};
      for (const offset of [-.48,0,.48]) {
        const eye = {...pane,[along]:pane[along]+offset,[axis]:pane[axis]-s*.11};
        assert.equal(cast(surfaces, new Set(), eye, dir, .22)?.part.id, pane.id);
        assert.equal(cast(surfaces, new Set([pane.id]), eye, dir, .22), undefined, pane.id);
      }
    }
    for (const p of surfaces) {
      if (p === pane) continue;
      const overlap = Math.abs(p.x-pane.x) < (p.width+pane.width)/2-1e-7 &&
        Math.abs(p.y-pane.y) < (p.height+pane.height)/2-1e-7 &&
        Math.abs(p.z-pane.z) < (p.depth+pane.depth)/2-1e-7;
      assert.ok(!overlap, pane.id+' 与 '+p.id+' 重叠');
    }
  }
});

test('东侧窗间保留砖墙，凿墙后重开窗洞不会补回缺口', () => {
  const dir = {x:-1,y:0,z:0};
  for (const z of [13.69,13.75,13.81,15]) {
    const origin = {x:-6,y:1.79,z};
    assert.equal(cast(surfaces, new Set(), origin, dir, 2)?.part.id, 'shell/east@7');
  }
  const panel = parts.find(p => p.id === 'shell/east@7');
  const boxes = carve(panel,[{x:-7.65,y:1.79,z:13.75,radius:.35}]).flatMap(openWindows);
  for (const z of [13.75,14.41]) {
    assert.equal(cast(boxes, new Set(), {x:-6,y:1.79,z}, dir, 2), undefined);
  }
});
