import { test } from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { Matrix4, Vector3 } from 'three/webgpu';
import { createRubble } from '../src/game/physics/rubble.ts';

const wall = { id: 'wall', kind: 'wall', material: 'brick', color: 0x964c3c,
  x: -12, y: 2, z: 14, width: 4.4, height: 1.4, depth: .14 };
const still = new Vector3();
const ready = R.init();

async function setup(t, box = wall) {
  await ready;
  const physics = new R.World(still);
  t.after(() => physics.free());
  const debris = new Set();
  const rubble = createRubble({ blueprint: { parts: [wall] }, debris }, physics, () => {});
  const pose = new Matrix4().makeRotationY(.93).setPosition(-7, .7, -10);
  const piece = rubble.spawn([box], 2, still, still, pose);
  const dir = new Vector3(0, 0, 1).transformDirection(piece.matrix);
  const ray = offset => rubble.hit(new Vector3(wall.x + offset, wall.y, wall.z - 1).applyMatrix4(piece.matrix), dir, 2);
  return { rubble, debris, dir, ray };
}

test('转动后的残墙按命中点凿深，读档仍能从原凹坑打通，不补回旧断口', async t => {
  // 撞击劈开后的边界不一定对齐体素网格。
  const { rubble, debris, dir, ray } = await setup(t, { ...wall, x: wall.x + .318, width: wall.width - .636 });
  const first = ray(.55), far = ray(-1.3);
  let count = 0;
  rubble.chisel(first, dir, false, (part, cut, x, y, z) => {
    count++;
    assert.equal(part.id, wall.id);
    assert.ok(first.point.distanceTo(cut) < .001);
    assert.ok(first.point.distanceTo({ x, y, z }) < .5);
  });
  assert.ok(count > 0);
  assert.equal(debris.size, 1);
  const depth = ray(.55).distance;
  assert.ok(depth > first.distance + .01 && depth < first.distance + wall.depth);
  const saved = rubble.save();
  rubble.reset(saved);
  assert.ok(Math.abs(depth - ray(.55).distance) < 1e-5);
  assert.ok(Math.abs(far.distance - ray(-1.3).distance) < 1e-5);
  assert.equal(ray(-1.57), undefined);
  assert.ok(ray(-1.56));
  for (let i = 0; i < 5 && ray(.55); i++) rubble.chisel(ray(.55), dir, false, () => {});
  assert.equal(ray(.55), undefined);
  assert.ok(ray(-1.3));
});

test('脉冲打穿残墙后仅保留缺口两边的独立刚体', async t => {
  const { rubble, debris, dir, ray } = await setup(t);
  rubble.chisel(ray(0), dir, true, () => {});
  assert.equal(debris.size, 2);
  assert.equal(ray(0), undefined);
  assert.notEqual(ray(-1.9).piece, ray(1.9).piece);
  for (const d of debris) assert.equal(d.body.numColliders(), d.boxes.length);
});
