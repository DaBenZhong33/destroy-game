import { Vector3, type Scene } from 'three/webgpu';
import { createBlade } from '../rendering/blade';
import { createSignPhysics } from '../physics/sign';
import { createRubble } from '../physics/rubble';
import { cast } from '../destruction/damage';
import type { WorldState } from '../world/state';

export async function setupGrip(scene: Scene, world: WorldState, impact: Parameters<typeof createRubble>[2]) {
  const {parts, objects} = world.blueprint;
  const physics = await createSignPhysics(parts, objects,world.blueprint.yard?.limit);
  const rubble = createRubble(world,physics.world,impact);
  const sign = world.blueprint.yard ? undefined : createBlade(scene);
  const initial = physics.snapshot();
  let started = -1;
  const target = new Vector3();
  function sync() {
    world.sign = physics.snapshot();
    sign?.sync(world.sign);
  }
  sync();
  function pick(origin: Vector3, dir: Vector3) {
    const d = sign?.distance(origin, dir) ?? Infinity;
    const range = cast(world.surfaces,world.missing,origin,dir,6)?.distance ?? 6;
    const hit = rubble.hit(origin,dir,Math.min(range,d));
    if (hit) return hit.piece.span <= 2.85 ? hit.piece : undefined;
    return d <= range ? 'sign' : undefined;
  }
  function release() {
    rubble.release();
    if (!world.sign.held) return;
    physics.release({x: 0, y: 0, z: 0});
    sync();
  }
  function step(origin: Vector3, dir: Vector3, pressed: boolean, held: boolean) {
    if (pressed) {
      const picked = pick(origin,dir);
      if (picked === 'sign') {
        physics.grab();
        started = world.tick;
        sync();
      } else if (picked) rubble.grab(picked);
    }
    if (!held) release();
    // 短按原位松脱；长按才向玩家移动，避免点击瞬间把侧招拽出雨棚上方。
    const follow = world.sign.held && world.tick - started > 10;
    const wasMoving = !world.sign.sleeping;
    target.copy(origin).addScaledVector(dir, 2.6);
    const moving = rubble.before(rubble.held ? target : undefined);
    const hits = physics.step(follow ? target : undefined, moving, rubble.contact);
    const collisions = moving || wasMoving ? rubble.after() : [];
    if (wasMoving || (moving && world.sign.detached)) {
      sync();
      world.change('building:120');
    }
    return {hits,moving,collisions};
  }
  function restore(pose = initial) {
    physics.restore(pose, world.missing, world.remnants);
    sync();
  }
  function remove(id: string) {
    physics.remove(id);
    sync();
  }
  function unmount() {
    if (world.sign.detached) return;
    physics.grab();
    physics.release({x:0,y:0,z:0});
    sync();
  }
  return {canGrab: (o: Vector3, d: Vector3) => !!pick(o,d), step, release, restore, remove,
    unmount, rubble, replace: physics.replace};
}
