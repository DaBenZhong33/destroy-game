import type { Part as ApartmentPart } from '../engine/types.ts';
import {materials} from '../engine/materials.ts';

export const hardness: Record<ApartmentPart['material'], number> = {
  fabric: materials.fabric.hardness, glass: materials.glass.hardness, wood: materials.wood.hardness,
  brick: materials.brick.hardness, concrete: materials.concrete.hardness, metal: materials.metal.hardness,
};
export type Mark = { id: string; amount: number; point: [number, number, number] };
export type Point = { x: number; y: number; z: number };
type Hit = { part: ApartmentPart; point: Point; distance: number };

const axes = ['x', 'y', 'z'] as const;
const dimension = { x: 'width', y: 'height', z: 'depth' } as const;

function precedes(a: ApartmentPart, b: ApartmentPart) {
  if (a.id !== b.id) return a.id < b.id;
  return (a.x-b.x || a.y-b.y || a.z-b.z || a.width-b.width || a.height-b.height || a.depth-b.depth)<0;
}

export function cast(parts: readonly ApartmentPart[], missing: ReadonlySet<string>, origin: Point,
                     dir: Point, range: number): Hit | undefined {
  const norm = Math.hypot(dir.x, dir.y, dir.z);
  if (!norm || !Number.isFinite(norm) || !(range > 0)) return;
  let distance = range / norm;
  const halfX = dir.x*distance*.5, halfY = dir.y*distance*.5, halfZ = dir.z*distance*.5;
  const cx = origin.x+halfX, cy = origin.y+halfY, cz = origin.z+halfZ;
  let part: ApartmentPart | undefined;
  // 将射线与三个轴向区间依次求交；平行于薄窗时避免除零。
  next: for (const p of parts) {
    // 用整段工具射线的包围盒排掉远处街区，避免逐轴求交、查询已拆编号。
    if (Math.abs(p.x-cx)>Math.abs(halfX)+p.width/2+1e-7 ||
        Math.abs(p.z-cz)>Math.abs(halfZ)+p.depth/2+1e-7 ||
        Math.abs(p.y-cy)>Math.abs(halfY)+p.height/2+1e-7) continue;
    if (missing.has(p.id)) continue;
    let near = 0, far = distance;
    for (const axis of axes) {
      const r = p[dimension[axis]] / 2, delta = p[axis] - origin[axis], v = dir[axis];
      if (!v) {
        if (Math.abs(delta) > r+1e-8) continue next;
        continue;
      }
      const a = (delta - r) / v, b = (delta + r) / v;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
      if (near > far) continue next;
    }
    if (!part || near < distance || (near === distance && precedes(p,part))) {
      distance = near;
      part = p;
    }
  }
  if (!part) return;
  const point = { x: origin.x + dir.x * distance, y: origin.y + dir.y * distance, z: origin.z + dir.z * distance };
  return { part, point, distance: distance * norm };
}

function mark({ part, point }: Hit, amount: number): Mark {
  return { id: part.id, amount, point: [point.x, point.y, point.z] };
}

export function strike(parts: readonly ApartmentPart[], missing: ReadonlySet<string>, origin: Point,
                       dir: Point, area: boolean): Mark[] {
  const first = cast(parts, missing, origin, dir, area ? 8 : 3);
  if (!first) return [];
  if (!area) return [mark(first, 1)];
  const hits = [mark(first, 1.95)];
  const center = first.point, radius = 1.6;
  // 候选取距中心最近的表面，稍向内收以免共面接缝误选相邻件。整次脉冲共用击打前的遮挡。
  for (const p of parts) {
    if (p.id === first.part.id || missing.has(p.id)) continue;
    const ray = { x: 0, y: 0, z: 0 };
    let distance2 = 0;
    for (const axis of axes) {
      const half = p[dimension[axis]] * .5, delta = center[axis] - p[axis];
      const offset = Math.max(-half, Math.min(half, delta));
      distance2 += (delta - offset) ** 2;
      ray[axis] = p[axis] + .999 * offset - origin[axis];
    }
    if (distance2 > radius ** 2 || ray.x * dir.x + ray.y * dir.y + ray.z * dir.z <= 0) continue;
    const hit = cast(parts, missing, origin, ray, 8);
    if (hit?.part !== p) continue;
    const point = hit.point;
    const d = Math.hypot(center.x - point.x, center.y - point.y, center.z - point.z);
    if (d <= radius) hits.push(mark(hit, 1.7 - d / radius));
  }
  return hits;
}

export function damage(parts: readonly ApartmentPart[], marks: Map<string, Mark>, missing: Set<string>,
                       events: Mark[]): string[] {
  const changed = new Set<string>();
  for (const event of events) {
    const { id, amount, point } = event;
    if (missing.has(id) || !Number.isFinite(amount) || amount <= 0 || !point.every(Number.isFinite)) continue;
    const part = parts.find(p => p.id === id);
    if (!part) continue;
    const limit = hardness[part.material];
    const total = Math.min(limit, (marks.get(id)?.amount ?? 0) + amount);
    marks.set(id, { id, amount: total, point: [...point] });
    if (total === limit) missing.add(id);
    changed.add(id);
  }
  return [...changed];
}
