import type {ApartmentPart as Part} from '../world/apartment.ts';
import {structural} from './structure.ts';

export const roadside = (id: string) => id.startsWith('prop/') || id.startsWith('front/');
export const assemblyId = (id: string) => id.slice(0, id.indexOf('/', id.indexOf('/')+1));
export const road = (id: string) => id.startsWith('road/');
export const bedrock = -.3;
export const voxelized = (p: Part) => !!p.grid || structural(p) || roadside(p.id) || road(p.id) ||
  (p.kind === 'furniture' && p.width*p.height*p.depth > .07) || p.id === '120/tower';

export function assemblies(parts: readonly Part[]) {
  const groups = new Map<string, Part[]>();
  for (const p of parts) if (roadside(p.id)) {
    const id = assemblyId(p.id);
    if (!groups.has(id)) groups.set(id,[]);
    groups.get(id)!.push(p);
  }
  return groups;
}

// 同一网格内要求面接触；不同零件之间允许模型本来的搭接和安装间隙。
function joined(a: Part, b: Part) {
  const x = (a.width+b.width)*.5 - Math.abs(a.x-b.x);
  const y = (a.height+b.height)*.5 - Math.abs(a.y-b.y);
  const z = (a.depth+b.depth)*.5 - Math.abs(a.z-b.z);
  if (a.id !== b.id) return Math.min(x,y,z) >= -.040001;
  return Math.min(x,y,z) >= -1e-6 && Number(x>1e-6)+Number(y>1e-6)+Number(z>1e-6) >= 2;
}

export function clusters(boxes: Part[]) {
  const pending = new Set(boxes);
  const groups: Part[][] = [];
  for (const first of pending) {
    pending.delete(first);
    const group = [first];
    for (const box of group) for (const other of pending) {
      if (!joined(box,other)) continue;
      group.push(other);
      pending.delete(other);
    }
    groups.push(group);
  }
  return groups;
}

export function unanchored(id: string, boxes: Part[], supported?: (box:Part)=>boolean) {
  const ground = id.startsWith('prop/car:') ? 0 : .15;
  const frontage = id.startsWith('front/');
  return clusters(boxes).filter(group => !group.some(b =>
    (b.y-b.height/2 <= ground+.04 && (frontage || !supported || supported(b))) ||
    (frontage && b.y+b.height/2 >= 10.5)));
}
