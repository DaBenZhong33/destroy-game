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
    return {loose:[...load.failed],sway:new Vector3()};
  }
  let loss=0;
  const sway = new Vector3();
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
      const center=new Vector3(), point=new Vector3();
      let mass=0;
      for (const b of loose) if (b.y>y) {
        center.addScaledVector(point.copy(b),volume(b));
        mass+=volume(b);
      }
      sway.copy(center).multiplyScalar(-1/Math.max(mass,1e-6));
      for (const p of piers) if (crosses(p,y)) sway.addScaledVector(point.copy(p),p.width*p.depth/(full*lost));
      for (const p of live) if (crosses(p,y)) sway.addScaledVector(point.copy(p),-p.width*p.depth/(full*lost));
      sway.y=0;
      sway.normalize().multiplyScalar(loss);
    }
  }
  if (loss) return {loose:[...new Set([...loose,...load.failed])],sway};
}

// 失稳后墙面与各层板脱开，开间内仍相连的部件共同运动。不要将所有楼层焊成一个盒。
export function fractureFrame(boxes:Part[]) {
  const spans=new Map<string,Part[]>();
  for (const p of boxes) {
    const kind=face(p);
    // 以梁板开间分裂。跨层焊死的背墙会把整块楼板夹在原高。
    const bay=(v:number)=>Math.floor(v/5);
    const key=p.role==='column' || p.role==='beam' ? p.id :
      p.role==='slab' || p.role==='roof' ? [kind,bay(p.x),bay(p.z)].join('/') :
      [kind,kind==='side' && p.width>p.depth,Math.floor(p.y/3.78)].join('/');
    if (!spans.has(key)) spans.set(key,[]);
    spans.get(key)!.push(p);
  }
  return [...spans.values()].flatMap(clusters);
}
