import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { components } from './grid.mjs';
import { pitch } from './pitch.mjs';

function line(shape, x, y, count, vertical = false) {
  return Array.from({ length: count }, (_, i) => ({
    shape, x: x + (vertical ? 0 : i), y: y + (vertical ? i : 0), z: 0
  }));
}

const frame = [
  ...line('base', -4, 0, 9), ...line('left', -4, 1, 4, true),
  ...line('right', 4, 1, 4, true), ...line('deck', -4, 5, 9)
];
const single = frame.filter(c => c.shape !== 'left' || c.y !== 3);
const cut = single.filter(c => c.shape !== 'right' || c.y !== 3);
for (const [cells, sizes] of [[frame, [26]], [single, [25]], [cut, [13, 11]]]) {
  const groups = components(cells);
  assert.deepEqual(groups.map(g => g.length), sizes);
  const free = groups.filter(g => !g.some(c => c.shape === 'base'));
  assert.equal(free.length, sizes.length - 1);
  if (free.length) assert.equal(free[0].filter(c => c.shape === 'deck').length, 9);
  console.log({ cells: cells.length, sizes, detached: free.length });
}
for (const z of [0, 1]) {
  assert.equal(components([{x:0,y:0,z:0}, {x:1,y:1,z}]).length, 2);
}
assert.throws(() => components([...frame, frame[0]]), /Overlapping/);

await R.init();
const world = new R.World({x:0, y:0, z:0});
const wall = Array.from({length: 11}, (_, i) => line('wall', -5, i - 5, 11)).flat();
const fixed = world.createRigidBody(R.RigidBodyDesc.fixed());
function install(cells) {
  const coords = Int32Array.from(cells.flatMap(c => [c.x, c.y, c.z]));
  return world.createCollider(R.ColliderDesc.voxels(coords, {x:pitch,y:pitch,z:pitch}), fixed);
}
function shoot(x) {
  const ball = world.createRigidBody(R.RigidBodyDesc.dynamic()
    .setTranslation(x, .05, -.6).setLinvel(0, 0, 2).setCcdEnabled(true));
  world.createCollider(R.ColliderDesc.ball(.065), ball);
  for (let i = 0; i < 40; i++) world.step();
  const z = ball.translation().z;
  world.removeRigidBody(ball);
  return z;
}
const solid = install(wall);
const before = shoot(.05);
world.removeCollider(solid, true);
install(wall.filter(c => Math.abs(c.x) > 1 || Math.abs(c.y) > 1));
const through = shoot(.05);
const side = shoot(.35);
console.log({before, through, side});
assert.ok(before < 0 && through > .6 && side < 0);
world.free();
