import {Vector3} from 'three/webgpu';
import type {Part} from '../engine/types.ts';
import {materials} from '../engine/materials.ts';
import {clusters, type traceBuilding} from './assemblies.ts';

type Load = ReturnType<typeof traceBuilding>;
const volume = (p:Part) => p.width*p.height*p.depth;
const face = (p:Part) => p.id.split('/')[2];
const crosses = (p:Part,y:number) => y>=p.y-p.height/2-1e-6 && y<p.y+p.height/2-1e-6;

const pier=(p:Part)=>p.role==='wall'||p.role==='column';
const directions=Array.from({length:16},(_,i)=>new Vector3(Math.cos(i*Math.PI/8),0,Math.sin(i*Math.PI/8)));

function weight(parts:Part[]) {
  const center=new Vector3(),point=new Vector3();
  let mass=0;
  for (const p of parts) {
    const m=volume(p)*materials[p.material].density;
    center.addScaledVector(point.copy(p),m);
    mass+=m;
  }
  return {mass,center:center.divideScalar(mass||1)};
}

// 游戏框架的设计余量：满载时柱群与墙体按 6:4 分担，只有一类时独立承担。
// 从原截面标定单位承载力，切断后的窄余料不重新分得整根柱的承载力。
function section(original:Part[],live:Part[],demand:number,center:Vector3) {
  const area=(p:Part)=>p.width*p.depth;
  const columns=original.reduce((a,b)=>a+(b.role==='column'?area(b):0),0);
  const walls=original.reduce((a,b)=>a+(b.role==='wall'?area(b):0),0);
  const share=!columns?0:!walls?1:.6;
  const supports=live.map(p=>({p,capacity:area(p)*1.6*(p.role==='column'?share/columns:(1-share)/walls),arm:0}));
  const capacity=supports.reduce((sum,b)=>sum+b.capacity,0);
  if (capacity>=1.6-1e-7) return;
  const offset=new Vector3();
  for (const {p,capacity:c} of supports) {
    offset.x+=(center.x-p.x)*c;
    offset.z+=(center.z-p.z)*c;
  }
  // 每个方向把反力优先分给力臂最大的支点，直到抵消重量。这样仍不足以
  // 平衡力矩，才判定重心超出支承范围；不能把所有支点都当无限承载。
  const axis=new Vector3();
  let margin=0;
  for (const n of directions) {
    for (const s of supports) {
      const p=s.p;
      s.arm=(p.x-center.x)*n.x+(p.z-center.z)*n.z+
        (p.width*Math.abs(n.x)+p.depth*Math.abs(n.z))/2;
    }
    supports.sort((a,b)=>b.arm-a.arm);
    let left=Math.min(capacity,demand),moment=0;
    for (const s of supports) {
      const reaction=Math.min(left,s.capacity);
      moment+=s.arm*reaction;
      left-=reaction;
      if (left<=1e-8) break;
    }
    if (moment<margin) {margin=moment;axis.copy(n);}
  }
  if (capacity>=demand && margin>=-1e-6) return;
  const tilt=Math.min(1,1-capacity/1.6+Math.max(0,-margin)/demand);
  return {capacity,demand,margin,sway:(margin< -1e-6?axis:offset.normalize()).multiplyScalar(tilt)};
}

export function failure(members:Part[],load:Load) {
  const live=[...load.parent.keys()];
  if (!live.some(p=>p.role==='roof')) {
    if ([...load.failed].some(p=>p.role==='roof'))
      return {loose:[...load.failed],sway:new Vector3(),center:new Vector3()};
    return;
  }
  const base=(p:Part)=>pier(p)&&p.y-p.height/2<2.4;
  const before=members.filter(base),after=live.filter(base);
  if (before.length===after.length && after.every(p=>before.includes(p))) return;
  const upper=(p:Part)=>p.y>2.4;
  const {mass,center}=weight(live.filter(upper));
  const demand=mass/weight(members.filter(upper)).mass;
  for (let i=6;i<=24;i++) {
    const at=(p:Part)=>crosses(p,i/10);
    const original=before.filter(at);
    if (!original.length) continue;
    const result=section(original,after.filter(at),demand,center);
    if (!result) continue;
    const loose=live.filter(p=>p.role!=='ground' && p.role!=='foundation');
    return {...result,center,loose:[...loose,...load.failed]};
  }
}

// 失去侧向约束后，底层受压墙段还会向楼内空跨屈曲，避免各层等速平移、
// 上下墙段始终对齐。整栋无触底支承时无反力，仍从静止下落。
export function recoil(boxes:Part[],{sway,center}:NonNullable<ReturnType<typeof failure>>) {
  const velocity=sway.clone().multiplyScalar(1.8);
  const spin=new Vector3(sway.z,0,-sway.x).multiplyScalar(.45);
  const wall=boxes.find(b=>b.role==='wall' && face(b)==='side' && b.y<3.78);
  if (wall) {
    const inward=wall.width>wall.depth ? new Vector3(0,0,Math.sign(center.z-wall.z)) :
      new Vector3(Math.sign(center.x-wall.x),0,0);
    velocity.addScaledVector(inward,3.8*sway.length());
    const bend=wall.y<1.9 ? 1 : -1;
    spin.addScaledVector(new Vector3(inward.z,0,-inward.x),bend*2.2*sway.length());
  }
  return {velocity,spin};
}

// 失稳后墙面与各层板脱开，开间内仍相连的部件共同运动。不要将所有楼层焊成一个盒。
export function fractureFrame(boxes:Part[]) {
  const spans=new Map<string,Part[]>(),joints:Part[][]=[];
  for (const p of boxes) {
    const kind=face(p);
    // 以梁板开间分裂。跨层焊死的背墙会把整块楼板夹在原高。
    const bay=(v:number)=>Math.floor(v/5);
    if(kind==='side' && p.role==='wall' && p.y-p.height/2<.2 && p.height>2) {
      joints.push([{...p,y:p.y-p.height/4,height:p.height/2}],[{...p,y:p.y+p.height/4,height:p.height/2}]);
      continue;
    }
    const key=p.role==='column' || p.role==='beam' ? p.id :
      p.role==='slab' || p.role==='roof' ? [kind,bay(p.x),bay(p.z)].join('/') :
      [kind,kind==='side' && p.width>p.depth,Math.floor(p.y/3.78)].join('/');
    if (!spans.has(key)) spans.set(key,[]);
    spans.get(key)!.push(p);
  }
  return [...joints,...[...spans.values()].flatMap(clusters)];
}
