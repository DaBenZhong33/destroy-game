import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { components } from './grid.mjs';
import { pitch } from './pitch.mjs';

await R.init();
const thresholds = { soft: 4, hard: 9 }; // Experimental normal speeds in m/s.

function probe(speed, material, slide = 0) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 240;
  const layout = slide ? [[0, 2, 20]] : [[0, 2], [-0.4, 0.4], [0.4, 0.4], [0, 0, 20]];
  const supports = layout.map(([x, top, halfWidth = 0.025]) =>
    world.createCollider(R.ColliderDesc.cuboid(halfWidth, 0.05, 1)
      .setTranslation(x, top - 0.05, 0)));

  // Each connected span is a single box. Lock rotation to isolate normal impact.
  function span(cells, origin, velocity) {
    const center = cells.reduce((sum, c) => sum + c.x, 0) / cells.length;
    const body = world.createRigidBody(R.RigidBodyDesc.dynamic().lockRotations()
      .setTranslation(origin.x + center * pitch, origin.y, 0)
      .setLinvel(velocity.x, velocity.y, 0));
    const collider = world.createCollider(
      R.ColliderDesc.cuboid(cells.length * pitch / 2, pitch / 2, pitch / 2), body);
    return { cells, center, body, collider };
  }

  const beam = Array.from({ length: 15 }, (_, i) => ({ x: i - 7, y: 0, z: 0 }));
  let parts = [span(beam, { x: 0, y: 2.08 }, { x: slide, y: -speed })];
  const cuts = [];
  let contacts = 0;
  for (let step = 0; step < 480; step++) {
    const before = parts.map(({ body }) => ({ velocity: body.linvel(), pos: body.translation() }));
    world.step();
    parts = parts.flatMap((part, i) => {
      const { velocity, pos } = before[i];
      const { body, cells, center, collider } = part;
      let hit;
      for (const support of supports) {
        world.contactPair(collider, support, (m, flipped) => {
          if (!m.numSolverContacts()) return;
          let impulse = 0;
          for (let j = 0; j < m.numContacts(); j++) impulse += m.contactImpulse(j);
          if (impulse <= 0) return;
          contacts++;
          const n = m.normal();
          const normalSpeed = (flipped ? -1 : 1) * (velocity.x * n.x + velocity.y * n.y);
          if (normalSpeed < thresholds[material]) return;
          const x = center + Math.round((m.solverContactPoint(0).x - pos.x) / pitch);
          hit = { step, x, normalSpeed: +normalSpeed.toFixed(2) };
        });
      }
      if (!hit) return [part];
      const remaining = cells.filter(c => c.x !== hit.x);
      assert.equal(remaining.length, cells.length - 1);
      cuts.push(hit);
      const origin = body.translation();
      origin.x -= center * pitch;
      const after = body.linvel();
      world.removeRigidBody(body);
      return components(remaining).map(group => span(group, origin, after));
    });
  }
  const heights = parts.map(p => p.body.translation().y);
  const result = { speed, slide, material, contacts, cuts, bodies: parts.length,
    cells: parts.reduce((sum, p) => sum + p.cells.length, 0) };
  world.free();
  console.log(JSON.stringify(result));
  assert.ok(contacts > 0);
  assert.equal(result.cells + cuts.length, beam.length);
  if (speed === 6 && material === 'soft') {
    assert.deepEqual(cuts.map(c => c.x).sort((a, b) => a - b), [-4, 0, 4]);
    assert.equal(cuts[0].x, 0);
    assert.ok(cuts[1].step > cuts[0].step);
    assert.equal(parts.length, 4);
    assert.ok(heights.every(y => Math.abs(y - pitch / 2) < 0.005));
  } else {
    assert.equal(cuts.length, 0);
    assert.equal(parts.length, 1);
  }
}

probe(1, 'soft');
probe(1, 'soft', 6);
probe(6, 'hard');
probe(6, 'soft');
