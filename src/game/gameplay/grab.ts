import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { createSignPhysics } from '../physics/sign';
import { createRubble } from '../physics/rubble';
import { resolveTarget } from './target.ts';
import type { WorldState } from '../world/state';
import {isSample} from '../city/types.ts';
import {bladePart} from '../world/blade.ts';

export async function setupGrip(world: WorldState, impact: Parameters<typeof createRubble>[2],
                                emit:Parameters<typeof createRubble>[3]) {
  const {parts, objects} = world.blueprint;
  const physics = await createSignPhysics(parts, objects,world.blueprint.yard?.limit,world.blueprint.city,
    isSample(world.blueprint.city?.layout));
  const rubble = createRubble(world,physics.world,impact,emit,physics.fixedId);
  const sign = parts.some(p=>p.id===bladePart.id);
  const id = bladePart.id;
  const initial = physics.snapshot();
  let started = -1;
  const target = new Vector3();
  function sync() {
    world.sign = physics.snapshot();
  }
  function bladeTransform() {
    const p=world.sign;
    return new Matrix4().compose(new Vector3(p.x,p.y,p.z),new Quaternion(p.qx,p.qy,p.qz,p.qw),new Vector3(1,1,1))
      .multiply(new Matrix4().makeTranslation(-bladePart.x,-bladePart.y,-bladePart.z));
  }
  sync();
  function detach() {
    world.missing.add(id);
    world.refreshSurfaces([id]);
    physics.remove(id);
  }
  // 完整侧招可整块提起。首次切削已脱落的灯牌时，按当前姿态和速度交给通用残骸系统。
  function fragmentBlade() {
    const boxes = world.remnants.get(id) ?? [bladePart];
    const transform = bladeTransform();
    if (world.sign.detached) rubble.wakeBlade(transform);
    const {velocity,spin} = physics.takeBlade();
    if (!world.missing.has(id)) detach();
    world.supports.retained.set(id,[]);
    world.remnants.set(id,[]);
    world.fixedChanges?.add(id);
    sync();
    return rubble.spawn(boxes,0,velocity,spin,transform);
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
  function release() {
    rubble.release();
    if (!world.sign.held) return;
    physics.release({x: 0, y: 0, z: 0});
    sync();
  }
  function step(origin: Vector3, dir: Vector3, pressed: boolean, held: boolean,
                meter?:Parameters<typeof physics.step>[3]) {
    if (pressed) {
      // 松开后在同一物理步重新按下时，先恢复上一件物体的重力。
      if (world.sign.held || rubble.held) release();
      const picked = resolveTarget(world,rubble,origin,dir,2);
      if (picked?.allowed && picked.kind !== 'debris') {
        if (world.sign.detached) {
          rubble.wakeBlade(bladeTransform());
          physics.grab();
        }
        else detachMounted(true);
        started = world.tick;
        sync();
      } else if (picked?.allowed && picked.kind==='debris') rubble.grab(picked.piece);
    }
    if (!held) release();
    // 短按原位松脱；长按才向玩家移动，避免点击瞬间把侧招拽出雨棚上方。
    const follow = world.sign.held && world.tick - started > 10;
    const wasMoving = !world.sign.sleeping;
    target.copy(origin).addScaledVector(dir, 2.6);
    const moving = rubble.before(rubble.held ? target : undefined,physics.prepare);
    const hits = physics.step(follow ? target : undefined, moving, rubble.contact, meter);
    const collisions = moving || wasMoving ? rubble.after() : [];
    if (wasMoving || (moving && world.sign.detached)) {
      sync();
      world.change('building:120');
    }
    return {hits,moving:moving || (wasMoving && !rubble.stable()),collisions};
  }
  function restore(pose = initial) {
    if (pose.detached && !world.missing.has(id)) {
      world.missing.add(id);
      world.refreshSurfaces([id]);
    }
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
  function counts() {
    return {bodies:physics.world.bodies.len(), colliders:physics.world.colliders.len()};
  }
  return {step, release, restore, remove, unmount, rubble, replace, fragmentBlade, counts};
}
