import {Quaternion,Vector3} from 'three/webgpu';
import {cast} from '../destruction/damage.ts';
import {entryPoint} from '../engine/occupancy.ts';
import {gridCell} from '../engine/localGrid.ts';
import type {Part} from '../engine/types.ts';
import type {debrisRay, VisibleDebris} from '../physics/rubble.ts';
import type {VisibleWorld} from '../world/state.ts';
import {bladePart} from '../world/blade.ts';

type Target<D extends VisibleDebris> = {
  cell?: ReturnType<typeof gridCell>;
  part: Part; point: Vector3; distance: number; canGrab: boolean; canDamage: boolean; allowed: boolean;
} & ({kind:'fixed'} | {kind:'blade'} | {kind:'debris'; piece: D});

const ranges = [3,8,6];
const none = new Set<string>();

// 和残骸一样在局部空间投射，避免渲染网格的背面剔除或插值影响物理步。
export function bladeLocal(world: VisibleWorld, p: Vector3) {
  const s = world.sign;
  const inverse = new Quaternion(s.qx,s.qy,s.qz,s.qw).normalize().invert();
  const point = p.clone().sub(s).applyQuaternion(inverse).add(bladePart);
  return {point,inverse};
}

export function resolveTarget<D extends VisibleDebris>(world: VisibleWorld, rubble: {hit:ReturnType<typeof debrisRay<D>>},
                              origin: Vector3, direction: Vector3, tool: number): Target<D> | undefined {
  const range = ranges[tool];
  const dir = direction.clone().normalize();
  if (!range || !dir.lengthSq()) return;
  const boxes = world.surfaceIndex?.along(origin,dir,range) ?? world.surfaces;
  const fixed = cast(boxes,world.missing,origin,dir,range);
  const loose = rubble.hit(origin,dir,range);
  let blade;
  if (world.sign?.detached) {
    const {point,inverse} = bladeLocal(world,origin);
    blade = cast([bladePart],none,point,dir.clone().applyQuaternion(inverse),range);
  }
  // 同距依次选独立牌、残骸、固定件。先确定遮挡，再判断能力。
  const distance = Math.min(blade?.distance ?? Infinity,loose?.distance ?? Infinity,fixed?.distance ?? Infinity);
  if (!Number.isFinite(distance)) return;
  const hit = blade && blade.distance <= distance + 1e-7
    ? {kind:'blade' as const, part:bladePart, distance:blade.distance}
    : loose && loose.distance <= distance + 1e-7
      ? {kind:'debris' as const, part:loose.box, distance:loose.distance, piece:loose.piece}
      : {kind:'fixed' as const, part:fixed!.part, distance:fixed!.distance};
  const canDamage = !hit.part.protected;
  const canGrab = hit.kind==='debris' ? hit.piece.span<=2.85 : hit.part.id===bladePart.id;
  const point=origin.clone().addScaledVector(dir,hit.distance);
  let cell;
  if (hit.part.grid?.origin) {
    const inverse=hit.kind==='debris' && hit.piece.inverse;
    const inside=entryPoint(hit.part,inverse ? point.clone().applyMatrix4(inverse) : point,
      inverse ? dir.transformDirection(inverse) : dir);
    cell=gridCell(hit.part,inside);
  }
  return {...hit, point, ...(cell && {cell}), canGrab, canDamage,
    allowed:tool===2 ? canGrab : canDamage};
}
