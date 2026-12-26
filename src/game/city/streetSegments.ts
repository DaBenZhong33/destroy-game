import type { City } from './types.ts';
import type { SamplePlan } from './sample.ts';

export type Side = -1 | 1;
export type SegmentId = 'o-' | 'o+' | 'r-' | 'r+';
export interface Segment {
  id: SegmentId;
  alongX: boolean;
  sign: Side;
  grade: 'B' | 'A' | 'S';
  use: 'shops' | 'residential';
  frontage: {side: Side; from: number; to: number; face: string; shops: boolean}[];
}

export const sides = [-1,1] as const;
// 街口保留标线、信号灯与街牌。以下距离、用途及等级均是游戏规则。
export const streetBands = {start: 12, verge: 1.36, walk: 1.2, parking: 2.3, lane: 3};

export function streetSegments(plans: Map<string,SamplePlan>): Segment[] {
  const segments: Segment[] = [];
  for (const alongX of [false,true]) for (const sign of sides) {
    const axis = alongX ? 0 : 1, street = alongX ? 'r' : 'o';
    const frontage: Segment['frontage'] = [];
    for (const plan of plans.values()) for (const run of plan.fronts) {
      if (run.face.id !== street || Math.sign(run.start[axis]) !== sign || run.width < 3) continue;
      const a = Math.abs(run.start[axis]), b = Math.abs(run.end[axis]);
      frontage.push({side:run.start[1-axis] > 0 ? 1 : -1, from:Math.min(a,b), to:Math.max(a,b),
        face:run.key, shops:run.shops > 0});
    }
    frontage.sort((a,b)=>a.side-b.side || a.from-b.from);
    segments.push({id: `${street}${sign === 1 ? '+' : '-'}`, alongX, sign, grade:'B', use:'shops', frontage});
  }
  return segments;
}

export function streetPoint(segment: Segment, distance: number, across: number): [number,number] {
  const along = segment.sign * distance;
  return segment.alongX ? [along,across] : [across,along];
}

// 在给定的街道断面上，寻找道路中心到指定一侧的第一条路缘。
export function curbAt(city: City, alongX: boolean, distance: number, side: number) {
  const axis = alongX ? 0 : 1;
  let closest = Infinity;
  for (const { points } of city.curbs) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if ((a[axis] > distance) === (b[axis] > distance)) continue;
      const t = (distance - a[axis]) / (b[axis] - a[axis]);
      const crossing = a[1 - axis] + (b[1 - axis] - a[1 - axis]) * t;
      if (side * crossing > 0) closest = Math.min(closest, side * crossing);
    }
  }
  return closest;
}

export function streetSection(city: City, segment: Segment, side: Side, distance: number) {
  const face = segment.frontage.find(f=>f.side === side && distance >= f.from && distance <= f.to);
  if (!face || distance < streetBands.start) return;
  const along = segment.sign * distance;
  const curb = curbAt(city,segment.alongX,along,side);
  const width = curb + curbAt(city,segment.alongX,along,-side);
  if (!Number.isFinite(width)) return;
  return {curb,width,face};
}
