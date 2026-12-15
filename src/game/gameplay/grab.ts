import { Vector3, type Scene } from 'three/webgpu';
import { createBlade } from '../rendering/blade';
import { createSignPhysics } from '../physics/sign';
import { cast } from '../destruction/damage';
import type { WorldState } from '../world/state';

export async function setupGrip(scene: Scene, world: WorldState) {
  const {parts, objects} = world.blueprint;
  const physics = await createSignPhysics(parts, objects);
  const sign = createBlade(scene);
  const initial = physics.snapshot();
  let started = -1;
  const target = new Vector3();
  function sync() {
    world.sign = physics.snapshot();
    sign.sync(world.sign);
  }
  sync();
  function canGrab(origin: Vector3, dir: Vector3) {
    const d = sign.distance(origin, dir);
    return d <= 6 && !cast(parts, world.missing, origin, dir, d - .001);
  }
  function release() {
    if (!world.sign.held) return;
    physics.release({x: 0, y: 0, z: 0});
    sync();
  }
  function step(origin: Vector3, dir: Vector3, pressed: boolean, held: boolean) {
    if (pressed && canGrab(origin, dir)) {
      physics.grab();
      started = world.tick;
      sync();
    }
    if (!held) release();
    // 短按原位松脱；长按才向玩家移动，避免点击瞬间把侧招拽出雨棚上方。
    const follow = world.sign.held && world.tick - started > 10;
    const wasMoving = !world.sign.sleeping;
    const hits = physics.step(follow ? target.copy(origin).addScaledVector(dir, 2.6) : undefined);
    if (wasMoving) {
      sync();
      world.change('building:120');
    }
    return hits;
  }
  function restore(pose = initial) {
    physics.restore(pose, world.missing);
    sync();
  }
  function remove(id: string) {
    physics.remove(id);
    sync();
  }
  return {canGrab, step, release, restore, remove};
}
