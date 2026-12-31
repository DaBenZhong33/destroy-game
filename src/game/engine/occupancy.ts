import type {PartBox} from './types.ts';
import {pitch} from './pitch.ts';

export const dimensions = {x:'width',y:'height',z:'depth'} as const;
export type Axis = keyof typeof dimensions;
export const axes = ['x','y','z'] as const;

// 精凿和准星读数都取射线刚进入实体的那一侧。
export function entryPoint(hit:PartBox,point:Record<Axis,number>,dir:Record<Axis,number>) {
  const inside=(a:Axis)=>{
    const r=hit[dimensions[a]]/2-1e-6;
    return Math.min(hit[a]+r,Math.max(hit[a]-r,point[a]+dir[a]*1e-6));
  };
  return {x:inside('x'),y:inside('y'),z:inside('z')};
}

// 占格是局部整数半开区间。正端的原始轮廓仅裁剪表面，不平分格距。
// 切面只落在整数面，因而子盒负端仍是原网格原点的整数平移。
export function span(box:PartBox, axis:Axis) {
  const length = box[dimensions[axis]];
  const origin = box[axis]-length/2;
  const count = Math.max(1,Math.ceil(length/pitch-1e-8));
  const face = (i:number)=>origin+i*pitch;
  const center = (i:number)=>origin+(i+.5)*pitch;
  const surface = (i:number)=>i===count ? origin+length : face(i);
  const sample = (i:number)=>(surface(i)+surface(i+1))/2;
  const index = (x:number)=>x>=origin+length-1e-9 ? count : Math.floor((x-origin)/pitch+1e-8);
  return {origin,count,face,center,surface,sample,index};
}

export function occupancy(box:PartBox) {
  const x=span(box,'x'), y=span(box,'y'), z=span(box,'z');
  return {x,y,z,count:x.count*y.count*z.count};
}

// 相对于源实盒的格号，包含最后一格的原轮廓检查。
export function interval(source:PartBox, box:PartBox, axis:Axis) {
  const grid=span(source,axis), half=box[dimensions[axis]]/2;
  const low=box[axis]-half, high=box[axis]+half;
  const start=Math.round((low-grid.origin)/pitch);
  const end=start+span(box,axis).count;
  if (start<0 || end>grid.count || Math.abs(low-grid.face(start))>1e-7 ||
      Math.abs(high-grid.surface(end))>1e-7) return;
  return {start,end};
}
