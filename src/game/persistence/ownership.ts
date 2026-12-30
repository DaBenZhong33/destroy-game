import type {Part,PartBox} from '../engine/types.ts';
import {axes,interval} from '../engine/occupancy.ts';
import {openWindows} from '../world/windows.ts';
import type {SaveSnapshot} from './snapshot.ts';

export function sources(p:Part) {
  return p.profile ?? openWindows(p);
}

// 局部坐标不会随刚体运动改变。一个源实盒的一格只能属于一份固定余料或一个刚体。
export function ownership(parts:ReadonlyMap<string,Part>) {
  const groups=new Map<string,{source:Part;boxes:PartBox[]}[]>();
  return (id:string,box:PartBox)=>{
    if (!groups.has(id)) {
      const p=parts.get(id);
      if (!p) return false;
      groups.set(id,sources(p).map(source=>({source,boxes:[]})));
    }
    const group=groups.get(id)!.find(g=>axes.every(a=>interval(g.source,box,a)));
    if (!group) return false;
    for (const other of group.boxes) {
      if (2*Math.abs(box.x-other.x)<box.width+other.width-1e-7 &&
          2*Math.abs(box.y-other.y)<box.height+other.height-1e-7 &&
          2*Math.abs(box.z-other.z)<box.depth+other.depth-1e-7) return false;
    }
    group.boxes.push(box);
    return true;
  };
}

export function validOwnership(parts:ReadonlyMap<string,Part>,save:SaveSnapshot) {
  const claim=ownership(parts);
  for (const {id,boxes} of save.retained??[]) for (const b of boxes) if (!claim(id,b)) return false;
  for (const r of save.rubble) for (const b of r.boxes) if (!claim(b.id,b)) return false;
  return true;
}
