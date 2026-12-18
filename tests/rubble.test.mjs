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
  return { rubble, debris, dir, ray, physics };
}

test('转动后的残墙按命中点凿深，读档仍能从原凹坑打通，不补回旧断口', async t => {
  // 撞击劈开后的边界不一定对齐体素网格。
  const { rubble, debris, dir, ray } = await setup(t, { ...wall, x: wall.x + .318, width: wall.width - .636 });
  const first = ray(.55), far = ray(-1.3);
  let count = 0;
  rubble.chisel(first, dir, false, (part, cut, x, y, z, cell) => {
    count++;
    assert.equal(part.id, wall.id);
    assert.equal(cell.matrix, first.piece.matrix);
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

test('旋转残墙的外角在包围球内，射线不超过工具长度', async t => {
  const { rubble, debris, dir } = await setup(t);
  const [piece] = debris;
  const origin = new Vector3(wall.x + 2.19, wall.y + .69, wall.z - 1).applyMatrix4(piece.matrix);
  assert.equal(rubble.hit(origin, dir, .92), undefined);
  const hit = rubble.hit(origin, dir.multiplyScalar(3), .94);
  assert.equal(hit.piece, piece);
  assert.ok(Math.abs(hit.point.distanceTo(origin) - .93) < 1e-5);
});

test('残骸砸中同一固定件按最高法向动能结算一次，轻触无伤害', async t => {
  const { physics, rubble } = await setup(t);
  rubble.reset();
  const events = new R.EventQueue(true);
  t.after(() => events.free());
  const floor = physics.createCollider(R.ColliderDesc.cuboid(8,.1,2).setTranslation(0,-.1,0));
  const drop = (x, width, speed) => rubble.spawn([
    { ...wall, x, y: .75, z: 0, width },
  ], 2, {x:0,y:-speed,z:0}, still);
  const tick = () => {
    rubble.before();
    physics.step(events);
    events.drainCollisionEvents((a,b,start) => {
      if (start && (a === floor.handle || b === floor.handle)) rubble.contact(a,b,'floor');
    });
    return rubble.after();
  };
  const heavy = drop(-3, 2, 0), light = drop(3, .5, 0), slow = drop(0, 1, 0);
  for (let i = 0; i < 6; i++) tick();
  for (const [d, y] of [[heavy, -5], [light, -6], [slow, -1]]) {
    d.body.setLinvel({x:0,y,z:0},true);
  }
  const strikes = Array.from({length: 12}, tick).flat();
  assert.equal(strikes.length, 1);
  assert.equal(strikes[0].id, 'floor');
  assert.equal(strikes[0].mass, heavy.body.mass());
  assert.ok(strikes[0].point[0] < -1 && strikes[0].speed > 4.5);
  assert.equal(rubble.stats.impacts, 2);
});
