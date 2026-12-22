import { Vector3, type Scene } from 'three/webgpu';
import { createBlade } from '../rendering/blade';
import { createSignPhysics } from '../physics/sign';
import { createRubble } from '../physics/rubble';
import { cast } from '../destruction/damage';
import type { WorldState } from '../world/state';
import {bladePart} from '../world/blade.ts';

export async function setupGrip(scene: Scene, world: WorldState, impact: Parameters<typeof createRubble>[2],
                                emit:Parameters<typeof createRubble>[3]) {
  const {parts, objects} = world.blueprint;
  const physics = await createSignPhysics(parts, objects,world.blueprint.yard?.limit);
  const rubble = createRubble(world,physics.world,impact,emit);
  const sign = world.blueprint.yard ? undefined : createBlade(scene);
  const id = bladePart.id;
  const initial = physics.snapshot();
  let started = -1;
  const target = new Vector3();
  function sync() {
    world.sign = physics.snapshot();
    sign?.sync(world.sign,world.sign.detached || (!world.missing.has(id) && !world.remnants.has(id)));
  }
  sync();
  function detach() {
    world.missing.add(id);
    world.surfaces = world.surfaces.filter(b=>b.id!==id);
    physics.remove(id);
  }
  // 完整侧招可整块提起。首次切削已脱落的灯牌时，按当前姿态和速度交给通用残骸系统。
  function fragmentBlade() {
    const boxes = world.remnants.get(id) ?? [bladePart];
    const transform = sign!.transform();
    const {velocity,spin} = physics.takeBlade();
    if (!world.missing.has(id)) detach();
    world.supports.retained.set(id,[]);
    world.remnants.set(id,[]);
    sync();
    return rubble.spawn(boxes,0,velocity,spin,transform);
  }
  function bladeDistance(origin:Vector3,dir:Vector3) {
    return world.sign.detached && sign ? sign.distance(origin,dir) : Infinity;
  }
  function detachMounted(hold:boolean) {
    if (world.remnants.has(id)) {
      const piece = fragmentBlade();
      if (hold) rubble.grab(piece);
    } else {
      detach();
      physics.grab();
      if (!hold) physics.release({x:0,y:0,z:0});
      sync();
    }
  }
  function pick(origin: Vector3, dir: Vector3) {
    const fixed = cast(world.surfaces,world.missing,origin,dir,6);
    const d = bladeDistance(origin,dir);
    const range = fixed?.distance ?? 6;
    const hit = rubble.hit(origin,dir,Math.min(range,d));
    if (hit) return hit.piece.span <= 2.85 ? hit.piece : undefined;
    return d <= range || fixed?.part.id===id ? 'sign' : undefined;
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
        if (world.sign.detached) physics.grab();
        else detachMounted(true);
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
    if (pose.detached) world.missing.add(id);
    physics.restore(pose, world.missing, world.remnants);
    sync();
  }
  function remove(id: string) {
    physics.remove(id);
    sync();
  }
  function unmount() {
    if (sign && !world.missing.has(id)) detachMounted(false);
  }
  function replace(part:string,boxes:readonly (typeof bladePart)[]) {
    physics.replace(part,boxes);
    if (part===id) sync();
  }
  return {canGrab: (o: Vector3, d: Vector3) => !!pick(o,d), step, release, restore, remove,
    unmount, rubble, replace, bladeDistance, fragmentBlade};
}
