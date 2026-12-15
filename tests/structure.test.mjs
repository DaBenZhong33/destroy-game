import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildApartment} from '../src/game/world/apartment.ts';
import {buildShell} from '../src/game/world/shell.ts';
import {Supports, connections, partition, foundation} from '../src/game/destruction/structure.ts';

const parts = [...buildShell(), ...buildApartment()];
const tiles = partition(parts);
const graph = connections(tiles);
test('分区不重复、保留门洞与原体积，地基不随楼体脱落', () => {
  const volume = list => list.reduce((v, p) => v + p.width * p.depth * p.height, 0);
  assert.ok(Math.abs(volume(parts) - volume(tiles)) < 1e-6);
  assert.equal(new Set(tiles.map(p => p.id)).size, tiles.length);
  assert.equal(graph.flatMap(g => g.members).length, tiles.filter(p => !foundation(p)).length);
  for (const s of graph) for (const i of s.links) assert.ok(graph[i].links.includes(s.i));
});
test('孤立缺口仍能站立，局部失托后停手继续传递，换侧改变传播次序', () => {
  function run(first) {
    const supports = new Supports(graph);
    supports.weaken(first, .45);
    for (let i = 0; i < 300; i++) assert.equal(supports.advance(1/60).length, 0);
    supports.weaken(first, .6);
    assert.deepEqual(supports.advance(1/60).map(s => s.i), [first]);
    for (let i = 0; i < 480; i++) supports.advance(1/60);
    const order = [...supports.failed];
    assert.equal(order.length, graph.length);
    assert.equal(order[1], first + 12);
    supports.reset();
    assert.ok(!supports.failed.size && supports.stress.every(v => !v));
    return order;
  }
  assert.notDeepEqual(run(0).slice(2), run(3).slice(2));
});
