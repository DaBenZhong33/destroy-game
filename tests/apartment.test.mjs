import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApartment, entrances, stairs } from '../src/game/world/apartment.ts';

const parts = buildApartment();
const epsilon = 1e-8;
const bottom = p => p.y - p.height / 2;
const top = p => p.y + p.height / 2;
const covers = (p, x, z, radius = 0) =>
  Math.abs(p.x - x) < p.width / 2 + radius - epsilon && Math.abs(p.z - z) < p.depth / 2 + radius - epsilon;

test('公寓分件编号可复现，实体均在房屋边界内且没有重叠体积', () => {
  assert.deepEqual(buildApartment(), parts);
  assert.equal(new Set(parts.map(p => p.id)).size, parts.length);
  for (const [i, p] of parts.entries()) {
    assert.ok(p.width > 0 && p.depth > 0 && p.height > 0, p.id);
    assert.ok(p.x - p.width / 2 >= -22.65 - epsilon && p.x + p.width / 2 <= -7.65 + epsilon, p.id);
    assert.ok(p.z - p.depth / 2 >= 7.7 - epsilon && p.z + p.depth / 2 <= 19.7 + epsilon, p.id);
    assert.ok(bottom(p) >= -0.03 - epsilon && top(p) <= 7.75 + epsilon, p.id);
    for (let j = 0; j < i; j++) {
      const q = parts[j];
      if (bottom(p) >= top(q) - epsilon || top(p) <= bottom(q) + epsilon) continue;
      assert.ok(Math.abs(p.x - q.x) >= (p.width + q.width) / 2 - epsilon ||
        Math.abs(p.z - q.z) >= (p.depth + q.depth) / 2 - epsilon, p.id + ' 与 ' + q.id);
    }
  }
});

test('楼梯连续升高 3.8 米，踏步有双侧扶手，头顶到平台无遮挡', () => {
  const steps = parts.filter(p => p.kind === 'step').sort((a, b) => a.z - b.z);
  assert.equal(steps.length, stairs.count);
  let y = 0.15, end = stairs.start;
  for (const p of steps) {
    assert.ok(Math.abs(top(p) - y - 0.19) < epsilon);
    assert.ok(Math.abs(p.z - p.depth / 2 - end) < epsilon);
    assert.ok(Math.abs(p.x - entrances.lobby) < epsilon && p.width >= 1.8);
    assert.equal(parts.filter(q => q.id.startsWith(p.id + '/grip/')).length, 2);
    const above = parts.filter(q => q.kind !== 'step' && covers(q, p.x, p.z, 0.33) &&
      bottom(q) < top(p) + 1.9 && top(q) > top(p) + epsilon);
    assert.deepEqual(above, []);
    end += p.depth;
    y = top(p);
  }
  assert.ok(Math.abs(y - 3.95) < epsilon && Math.abs(end - 17.4) < epsilon);
  assert.ok(parts.some(p => p.kind === 'floor' && covers(p, stairs.x, end + 0.01) && Math.abs(top(p) - y) < epsilon));
});

// 10 厘米网格，角色用宽 64 厘米、高 1.8 米的包围盒保守验算。外墙以内才可连通。
function walkingMap(y) {
  const radius = 0.32;
  const floors = parts.filter(p => p.kind === 'floor' && Math.abs(top(p) - y) < epsilon);
  const blocks = parts.filter(p => top(p) > y + epsilon && bottom(p) < y + 1.8);
  const accessible = new Set();
  const key = (x, z) => Math.round(x * 10) * 1000 + Math.round(z * 10);
  for (let i = -221; i <= -82; i++) for (let j = 83; j <= 191; j++) {
    const x = i / 10, z = j / 10;
    if (floors.some(p => covers(p, x, z)) && !blocks.some(p => covers(p, x, z, radius))) {
      accessible.add(key(x, z));
    }
  }
  return (start, destinations) => {
    const origin = key(...start);
    assert.ok(accessible.has(origin), '起点被挡：' + start);
    const visited = new Set([origin]);
    for (const point of visited) {
      for (const delta of [1, -1, 1000, -1000]) {
        if (accessible.has(point + delta)) visited.add(point + delta);
      }
    }
    for (const [name, x, z] of destinations) assert.ok(visited.has(key(x, z)), '无法到达：' + name);
  };
}

test('临街三个入口到各自营业区、后室和楼梯起点都有通路', () => {
  const route = walkingMap(0.15);
  route([entrances.deli, 8.3], [['货架之间', -10.8, 12.9], ['操作间', -13.3, 16.1], ['储藏室', -9.5, 17.2]]);
  route([entrances.laundry, 8.3], [['洗衣机', -20, 12.7], ['设备间', -19, 17.7]]);
  route([entrances.lobby, 8.3], [['楼梯起点', stairs.x, 10.6]]);
});

test('二楼后平台连通 2A、2B 各房间，不从楼梯洞抄近路', () => {
  walkingMap(3.95)([stairs.x, 18.5], [
    ['2A 客厅', -12.9, 17.4], ['2A 厨房', -10.8, 17.8], ['2A 卧室', -13.2, 10.1],
    ['2A 卫生间', -15.4, 9.5], ['2B 卫生间', -20.7, 17.7], ['2B 厨房', -20.8, 14.2],
    ['2B 床边', -19.4, 10.1], ['2B 书桌', -18.7, 10.4],
  ]);
});
