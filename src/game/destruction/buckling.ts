import {Vector3} from 'three/webgpu';
import type {Part} from '../engine/types.ts';
import {materials} from '../engine/materials.ts';
import {clusters, type traceBuilding} from './assemblies.ts';
import {cutGroups} from './connectivity.ts';

type Load = ReturnType<typeof traceBuilding>;
const loadPlane=2.4;
const face = (p:Part) => p.id.split('/')[2];
const crosses = (p:Part,y:number) => y>=p.y-p.height/2-1e-6 && y<p.y+p.height/2-1e-6;

const pier=(p:Part)=>p.role==='wall'||p.role==='column';
const directions=Array.from({length:16},(_,i)=>new Vector3(Math.cos(i*Math.PI/8),0,Math.sin(i*Math.PI/8)));

function upperWeight(parts:Part[],plane:number) {
  const center=new Vector3(),point=new Vector3();
  let mass=0;
  for (const p of parts) {
    // 跨截面的盒只计上段，切削重新分盒不应改变未损部分的质量和一阶矩。
    const top=p.y+p.height/2;
    const height=Math.min(p.height,top-plane);
    if (height<=0) continue;
    const m=p.width*height*p.depth*materials[p.material].density;
    center.addScaledVector(point.set(p.x,top-height/2,p.z),m);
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
  // 同一构件的连通截面是一个支点，横向切成多个盒也不能改变反力分配。
  const byId=new Map<string,Part[]>();
  for (const p of live) {
    if (!byId.has(p.id)) byId.set(p.id,[]);
    byId.get(p.id)!.push(p);
  }
  const supports=[...byId.values()].flatMap(clusters).map(boxes=>{
    const column=boxes[0].role==='column';
    const total=boxes.reduce((sum,p)=>sum+area(p),0);
    const capacity=total*1.6*(column?share/columns:(1-share)/walls);
    const x=boxes.reduce((sum,p)=>sum+p.x*area(p),0)/total;
    const z=boxes.reduce((sum,p)=>sum+p.z*area(p),0)/total;
    return {boxes,capacity,x,z,arm:0};
  });
  const capacity=supports.reduce((sum,b)=>sum+b.capacity,0);
  if (capacity>=1.6-1e-7) return;
  const offset=new Vector3();
  for (const {x,z,capacity:c} of supports) {
    offset.x+=(center.x-x)*c;
    offset.z+=(center.z-z)*c;
  }
  // 每个方向把反力优先分给力臂最大的支点，直到抵消重量。这样仍不足以
  // 平衡力矩，才判定重心超出支承范围；不能把所有支点都当无限承载。
  const axis=new Vector3();
  let margin=0;
  for (const n of directions) {
    for (const s of supports) {
      s.arm=-Infinity;
      for (const p of s.boxes) {
        s.arm=Math.max(s.arm,(p.x-center.x)*n.x+(p.z-center.z)*n.z+
          (p.width*Math.abs(n.x)+p.depth*Math.abs(n.z))/2);
      }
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
  const detachedRoof=!live.some(p=>p.role==='roof') && [...load.failed].some(p=>p.role==='roof');
  const falling=detachedRoof ? {loose:[...load.failed],sway:new Vector3(),center:new Vector3()} : undefined;
  const base=(p:Part)=>pier(p)&&p.y-p.height/2<=loadPlane+1e-6;
  const before=members.filter(base),after=live.filter(base);
  if (before.length===after.length && after.every(p=>before.includes(p))) return falling;
  // 断柱会同时卸掉自身重量，不能用这部分减重抵消仍压在柱顶的偏心板荷载。
  let deck=Infinity;
  for (const p of members) if (p.role==='slab' || p.role==='roof') {
    const bottom=p.y-p.height/2;
    if (bottom>loadPlane) deck=Math.min(deck,bottom);
  }
  const loads=[];
  for (const plane of [loadPlane,deck]) {
    const {mass,center}=upperWeight(live,plane);
    if (!mass) break;
    loads.push({center,demand:mass/upperWeight(members,plane).mass});
  }
  if (!loads.length) return falling;
  for (let i=6;i<=24;i++) {
    const at=(p:Part)=>crosses(p,i/10);
    const original=before.filter(at);
    if (!original.length) continue;
    const remaining=after.filter(at);
    for (const {demand,center} of loads) {
      const result=section(original,remaining,demand,center);
      if (!result) continue;
      const loose=live.filter(p=>p.role!=='ground' && p.role!=='foundation');
      return {...result,center,loose:[...loose,...load.failed]};
    }
  }
  return falling;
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

// 不能只按盒中心分开间：通长窗台、檐口和招牌仍会把两侧墙片串在一起。
// 优先沿现有砖缝或窗边折断，保留连续的窗框；跨缝的实体按实际尺寸分到两侧。
export function wallBays(group:Part[]):Part[][] {
  if (!group.some(p=>p.role==='wall') || group.some(p=>p.protected)) return [group];
  for (const axis of ['x','z','y'] as const) {
    const size=axis==='x'?'width':axis==='z'?'depth':'height';
    // 分开跨楼层的附件链，不把单根高墙当作多层拼接。
    if (axis==='y' && group.length===1) continue;
    const edges=group.flatMap(p=>[p[axis]-p[size]/2,p[axis]+p[size]/2]);
    const low=Math.min(...edges), high=Math.max(...edges), span=high-low;
    if (span<=4.2) continue;
    const mid=(low+high)/2;
    let plane=mid, best=Infinity;
    for (const edge of [mid,...edges]) {
      const offset=Math.abs(edge-mid);
      if (offset>Math.min(.85,span*.16)) continue;
      let cost=offset;
      for (const b of group) {
        if (Math.abs(b[axis]-edge)<b[size]/2-.002) cost+=b.role==='window'?4:1;
      }
      if (cost<best) { best=cost; plane=edge; }
    }
    return cutGroups(group,axis,plane).flatMap(wallBays);
  }
  return [group];
}

// 失稳后墙面与各层板脱开，开间内仍相连的部件共同运动。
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
  return [...joints,...[...spans.values()].flatMap(clusters)].flatMap(wallBays);
}
