import {Vector3} from 'three/webgpu';
import type {Part} from '../engine/types.ts';
import {clusters, type traceBuilding} from './assemblies.ts';

type Load = ReturnType<typeof traceBuilding>;
const volume = (p:Part) => p.width*p.height*p.depth;
const face = (p:Part) => p.id.split('/')[2];
const crosses = (p:Part,y:number) => y>=p.y-p.height/2-1e-6 && y<p.y+p.height/2-1e-6;

// 首层开间失去侧向约束的游戏判据。按临街面分别比较同一水平截面，
// 不把窗洞算作损失，不把已失去触底路径的上半根墙墩算作余量。
export function failure(members:Part[],load:Load) {
  const current = [...load.parent.keys(),...load.failed];
  if (!current.some(p=>p.role==='roof')) return;
  const loose = current.filter(p=>p.role!=='ground' && p.role!=='foundation');
  if (!loose.some(p=>p.role==='roof' && load.parent.has(p))) {
    return {loose:[...load.failed],sway:new Vector3(),center:new Vector3()};
  }
  let loss=0;
  const sway = new Vector3(), center=new Vector3();
  for (const side of ['o','r']) {
    const piers = members.filter(p=>p.role==='wall' && face(p)===side && p.y-p.height/2<2.4);
    if (!piers.length) continue;
    const live = loose.filter(p=>p.role==='wall' && face(p)===side && load.parent.has(p));
    for (let i=6;i<=24;i++) {
      const y=i/10;
      const area = (boxes:Part[])=>boxes.reduce((a,p)=>a+(crosses(p,y)?p.width*p.depth:0),0);
      const full=area(piers);
      if (!full) continue;
      const lost=1-area(live)/full;
      if (lost<.65 || lost<=loss) continue;
      loss=lost;
      // 用失去的支承中心相对上部重心的偏心方向计算倾斜，不按楼号指定方向。
      const point=new Vector3();
      center.setScalar(0);
      let mass=0;
      for (const b of loose) if (b.y>y) {
        center.addScaledVector(point.copy(b),volume(b));
        mass+=volume(b);
      }
      center.divideScalar(Math.max(mass,1e-6));
      sway.copy(center).negate();
      for (const p of piers) if (crosses(p,y)) sway.addScaledVector(point.copy(p),p.width*p.depth/(full*lost));
      for (const p of live) if (crosses(p,y)) sway.addScaledVector(point.copy(p),-p.width*p.depth/(full*lost));
      sway.y=0;
      sway.normalize().multiplyScalar(loss);
    }
  }
  if (loss) return {loose:[...new Set([...loose,...load.failed])],sway,center};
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
