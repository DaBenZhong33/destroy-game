import type {ApartmentPart as Part} from '../world/apartment.ts';
import {bearingMember,carries,contacts} from '../city/structureRecord.ts';

export const roadside = (id: string) => id.startsWith('prop/') || id.startsWith('front/');
export const assemblyId = (id: string) => id.slice(0, id.indexOf('/', id.indexOf('/')+1));
export const road = (id: string) => id.startsWith('road/');
export const bedrock = -.3;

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
  if (id.startsWith('front/b')) return clusters([...traceBuilding(id,boxes).failed]);
  const ground = id.startsWith('prop/car:') ? 0 : .15;
  const frontage = id.startsWith('front/');
  return clusters(boxes).filter(group => !group.some(b =>
    (b.y-b.height/2 <= ground+.04 && (frontage || !supported || supported(b))) ||
    (frontage && b.y+b.height/2 >= 10.5)));
}

// 节点是剩余实体盒而不是部件号。同一根柱中间凿穿后，上下两段不能共享路径。
export function traceBuilding(id:string, boxes:readonly Part[]) {
  const links=new Map<Part,Part[]>(), parent=new Map<Part,Part|null>();
  for (const b of boxes) {
    if (assemblyId(b.id)!==id || !b.role) throw new Error('实楼承托归属不符 '+b.id);
    links.set(b,[]);
    if (b.role==='foundation' && b.y-b.height/2<=bedrock+1e-6) parent.set(b,null);
  }
  contacts(boxes,(a,b)=>{
    if (carries(a,b)) links.get(a)!.push(b);
    if (carries(b,a)) links.get(b)!.push(a);
  });
  // Map 按插入顺序拓展；只记录第一条有效路径，切削后从全部存活基础重新搜索。
  for (const a of parent.keys()) for (const b of links.get(a)!) {
    if (!parent.has(b)) parent.set(b,a);
  }
  const failed=new Set(boxes.filter(b=>!parent.has(b)));
  // 仍挂在失稳结构上的饰件随结构一起标记。只有已独立脱离的附件走旧残骸链。
  const pending=new Set([...failed].filter(bearingMember));
  for (const a of pending) for (const b of links.get(a)!) if (failed.has(b)) pending.add(b);
  const detached=[...failed].filter(b=>!pending.has(b));
  return {parent,failed,detached};
}
