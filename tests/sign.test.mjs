import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSignPhysics } from '../src/game/physics/sign.ts';
import { inStreet } from '../src/game/gameplay/walk.ts';
import { buildApartment } from '../src/game/world/apartment.ts';
import { buildShell } from '../src/game/world/shell.ts';

const parts = [...buildApartment(), ...buildShell()];
// 单独搭建可撤掉的玻璃支撑，街区里不再有这块水平玻璃。
const glass = {id:'test/glass',kind:'fixture',material:'glass',color:0xb7e6eb,
  x:-8.28,y:2.76,z:6.68,width:1.52,height:.04,depth:1.8};
const still = { x: 0, y: 0, z: 0 };

async function setup(t,fixtures=[]) {
  const sim = await createSignPhysics([...parts,...fixtures], []);
  t.after(() => sim.dispose());
  const tick = (n, target) => Array.from({ length: n }, () => sim.step(target)).flat();
  return { sim, tick };
}

test('侧招轻放玻璃不致损，失去支撑后唤醒，再次抓取可移至路面', async t => {
  const { sim, tick } = await setup(t,[glass]);
  sim.grab();
  assert.equal(sim.snapshot().held, true);
  assert.deepEqual(tick(60, { ...glass, y: 3.775 }), []);
  sim.release(still);
  assert.deepEqual(tick(300), []);
  assert.equal(sim.snapshot().sleeping, true);
  assert.ok(Math.abs(sim.snapshot().y - 3.76) < .01);
  sim.remove(glass.id);
  assert.equal(sim.snapshot().sleeping, false);
  assert.deepEqual(tick(600).map(hit => hit.id), ['shell/threshold']);
  assert.ok(sim.snapshot().y < 1.15);
  assert.equal(sim.snapshot().sleeping, true);
  sim.grab();
  tick(100, { x: -8, y: 1.45, z: 1 });
  assert.ok(Math.abs(sim.snapshot().z - 1) < .01);
  sim.release(still);
  tick(600);
  assert.ok(sim.snapshot().sleeping && sim.snapshot().y <= .99);
});

test('原位重落、快速撞击都仅结算一次，重建复原挂点与玻璃', async t => {
  const { sim, tick } = await setup(t,[glass]);
  const initial = sim.snapshot();
  for (const vy of [0, -28]) {
    sim.grab();
    sim.release({ ...still, y: vy });
    const hits = tick(600);
    assert.deepEqual(hits.map(hit => hit.id), [glass.id]);
    assert.ok(hits[0].speed > Math.max(3, -vy));
    sim.remove(glass.id);
    sim.restore(initial, new Set());
    assert.deepEqual(sim.snapshot(), initial);
    assert.deepEqual(tick(10), []);
  }
});

test('侧招落空不误伤，静止快照恢复不重演碰撞，外墙没有多余的玻璃支撑', async t => {
  const { sim, tick } = await setup(t);
  const initial = sim.snapshot();
  sim.grab();
  tick(80, { x: -8.02, y: 4.5, z: 2 });
  sim.release(still);
  assert.deepEqual(tick(600), []);
  const saved = sim.snapshot();
  assert.ok(saved.sleeping && saved.detached && !saved.held);
  sim.restore(initial, new Set());
  sim.grab();
  sim.release(still);
  assert.deepEqual(tick(600).map(hit => hit.id), ['shell/threshold']);
  assert.ok(sim.snapshot().y < 1.15);
  sim.restore(JSON.parse(JSON.stringify(saved)), new Set());
  assert.deepEqual(tick(120), []);
  for (const key of ['x', 'y', 'z', 'qx', 'qy', 'qz', 'qw']) {
    assert.ok(Math.abs(sim.snapshot()[key] - saved[key]) < 1e-5, key);
  }
  assert.equal(sim.snapshot().sleeping, true);
});

test('向街道尽头持续牵引或高速释放，侧招仍留在可玩区', async t => {
  const { sim, tick } = await setup(t);
  sim.grab();
  tick(80, { x: -8.02, y: 4.5, z: 0 });
  tick(420, { x: -60, y: 4.5, z: 0 });
  assert.ok(sim.snapshot().x < -41 && inStreet(sim.snapshot().x, sim.snapshot().z));
  sim.release({ ...still, x: -27 });
  tick(600);
  assert.ok(inStreet(sim.snapshot().x, sim.snapshot().z));
});
