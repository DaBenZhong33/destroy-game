import type {Part} from '../engine/types.ts';
import {assemblyId} from '../destruction/assemblies.ts';
import {connected} from '../destruction/connectivity.ts';
import {interiorPart} from './identity.ts';

type Joint='below'|'above'|'side'|'stair';
type Unit={parts:Part[];parents:Part[];joint:Joint;order:number};
const eps=1e-6;

function touches(p:Part,q:Part,joint:Joint) {
  const x=(p.width+q.width)/2-Math.abs(p.x-q.x);
  const z=(p.depth+q.depth)/2-Math.abs(p.z-q.z);
  const y=(p.height+q.height)/2-Math.abs(p.y-q.y);
  if (joint==='stair'||joint==='side') {
    if (y>eps && ((Math.abs(x)<eps && z>eps)||(Math.abs(z)<eps && x>eps))) return true;
    if (joint==='side') return false;
  }
  return x>eps && z>eps && Math.abs(y)<eps && (joint==='above'?q.y>p.y:q.y<p.y);
}

// 只从结构板单向传给室内件。柜体、同面墙与踢脚线等各自成组，不能借邻室或其他物品搭桥。
export function interiorSupport(parts:readonly Part[]) {
  const decks=new Map<string,Part[]>(), units=new Map<string,Unit>();
  const owner=new Map<string,Unit>(), dependents=new Map<string,Unit[]>();
  for (const p of parts) {
    if (p.role==='ground'||p.role==='slab'||p.role==='roof') {
      const key=assemblyId(p.id);
      if (!decks.has(key)) decks.set(key,[]);
      decks.get(key)!.push(p);
    }
    if (!interiorPart(p.id)) continue;
    const path=p.id.split('/');
    const key=path.slice(0,path[3]!=='room'?4:path[5]==='light'||path[5]==='door'?6:7).join('/');
    let unit=units.get(key);
    if (!unit) {
      unit={parts:[],parents:[],order:0,joint:'below'};
      units.set(key,unit);
    }
    unit.parts.push(p);
    owner.set(p.id,unit);
  }
  function link(unit:Unit,candidates:Part[],joint:Joint) {
    unit.joint=joint;
    for (const p of candidates) {
      if (!unit.parts.some(b=>touches(b,p,joint))) continue;
      unit.parents.push(p);
      if (!dependents.has(p.id)) dependents.set(p.id,[]);
      dependents.get(p.id)!.push(unit);
    }
  }
  for (const [key,unit] of units) {
    const path=key.split('/'), kind=path[3]==='room'?path[5]:path[3];
    const floor=path.slice(0,3).join('/'), room=path.slice(0,5).join('/');
    const slab=decks.get('front/'+path[1])??[];
    const group=(name:string)=>units.get(name)?.parts??[];
    if (kind==='gallery') {
      link(unit,slab,'side');
    } else if (kind==='rail') {
      unit.order=2;
      link(unit,slab,'below');
      link(unit,group(floor+'/gallery'),'below');
      link(unit,group(floor+'/step'),'below');
    } else if (kind==='step'||kind==='wall'||kind==='flooring'||kind==='ceiling') {
      unit.order=1;
      link(unit,slab,kind==='step'?'stair':kind==='ceiling'?'above':'below');
      if (kind!=='ceiling') link(unit,group(floor+'/gallery'),unit.joint);
      if (kind==='step') link(unit,group(path[0]+'/'+path[1]+'/'+(+path[2]+1)+'/gallery'),'stair');
    } else {
      unit.order=2;
      if (kind==='print') link(unit,group(room+'/wall/2'),'side');
      else if (kind==='door') link(unit,group(room+'/wall/3'),'side');
      else if (kind==='light') link(unit,group(room+'/ceiling'),'above');
      else if (kind==='lintel') link(unit,[...group(room+'/wall/3'),...group(room+'/wall/4')],'side');
      else link(unit,group(room+'/flooring'),'below');
    }
  }
  // 切口可能只移走同编号的一部分；下游挂点必须看本步尚未脱落的余料。
  return function unsupported(changed:Iterable<string>,missing:ReadonlySet<string>,remnants:ReadonlyMap<string,Part[]>) {
    const pending=new Set<Unit>(), loose=new Set<Part>(), groups:Part[][]=[];
    for (const id of changed) {
      const unit=owner.get(id);
      if (unit) pending.add(unit);
      for (const next of dependents.get(id)??[]) pending.add(next);
    }
    for (const unit of pending) for (const p of unit.parts) {
      for (const next of dependents.get(p.id)??[]) pending.add(next);
    }
    const current=(p:Part)=>missing.has(p.id)?[]:remnants.get(p.id)??[p];
    for (const unit of [...pending].sort((a,b)=>a.order-b.order)) {
      const anchors=unit.parents.flatMap(current).filter(p=>!loose.has(p));
      for (const group of connected(unit.parts.flatMap(current))) {
        if (group.some(b=>anchors.some(a=>touches(b,a,unit.joint)))) continue;
        groups.push(group);
        for (const b of group) loose.add(b);
      }
    }
    return groups;
  };
}
