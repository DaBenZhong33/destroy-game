import {Box3,Vector3} from 'three';
import type {generateFloor,InteriorRecord} from './plan.ts';
import type {Rect} from '../city/structureRecord.ts';
import {center} from './grid.ts';

type Plan=ReturnType<typeof generateFloor>;
type Cell={solid:Box3[];support:Box3[]};
const radius=.32, height=1.8, rise=.19, eps=1e-7;
const bin=(n:number)=>Math.floor(n/2);
const key=(x:number,y:number,z:number)=>x+'/'+y+'/'+z;
const volume=(x:number,y:number,z:number,w:number,h:number,d:number)=>
  new Box3(new Vector3(x-w/2,y-h/2,z-d/2),new Vector3(x+w/2,y+h/2,z+d/2));
const rectBox=(r:Rect,lo:number,hi:number)=>
  new Box3(new Vector3(r.x0,lo,r.z0),new Vector3(r.x1,hi,r.z1));

// 独立原型的轴对齐角色。仅沿完好的板面和踏步行走，不模拟重力或跨过井边。
export function createWalker(record:InteriorRecord,plans:Plan[],startLevel:number) {
  const start=plans.find(p=>p.level===startLevel);
  if (!start?.routes[0]?.[0] || plans.length!==record.stories.length ||
      record.stories.some(s=>!plans.some(p=>p.level===s.level && p.building===record.id && !p.diagnostics.length))) {
    throw new Error('漫游需要同栋全部可用楼层 '+record.id);
  }
  const position={...start.routes[0][0],y:start.base};
  const cells=new Map<string,Cell>();
  // 盒子周边预留一步及身体宽度，移动时只需要查目的格。
  function add(box:Box3,support=false) {
    const {min,max}=box;
    for (let x=bin(min.x-.4);x<=bin(max.x+.4);x++)
      for (let z=bin(min.z-.4);z<=bin(max.z+.4);z++)
        for (let y=bin(min.y-height-rise);y<=bin(max.y+1);y++) {
          const id=key(x,y,z);
          let c=cells.get(id);
          if (!c) cells.set(id,c={solid:[],support:[]});
          c.solid.push(box);
          if (support) c.support.push(box);
        }
  }
  const first=plans.find(p=>p.level===1)!;
  const stairs=first.reserved.find(r=>r.type==='stairs')?.bounds;
  if (!stairs) throw new Error('漫游缺少梯井 '+first.id);
  const hole=rectBox(stairs,first.base,first.base);
  for (const m of record.members) {
    const [x,y,z,w,h,d]=m.box;
    const box=volume(x,y,z,w,h,d);
    add(box,m.role==='ground' || m.role==='slab');
  }
  for (const plan of plans) {
    for (const p of plan.parts) {
      add(volume(p.x,p.y,p.z,p.width,p.height,p.depth),p.kind==='step' || p.kind==='floor' || !!p.flooring);
    }
    for (const item of plan.items) add(rectBox(item.bounds,plan.base,plan.base+height));
    for (const r of plan.reserved) if (r.type==='lift') add(rectBox(r.bounds,plan.base,plan.top));
  }

  // 洞内两跑只能在通宽平台换向；侧面和背面没有落脚口。
  const steps=first.parts.filter(p=>p.kind==='step').sort((a,b)=>a.y-b.y);
  const u=stairs.x1-stairs.x0>stairs.z1-stairs.z0?'x':'z', v=u==='x'?'z':'x';
  const turn=steps.find(p=>(v==='z'?p.depth:p.width)>hole.max[v]-hole.min[v]-eps);
  if (!turn) throw new Error('漫游缺少折返平台 '+first.id);
  const sign=turn[u]>center(stairs)[u]?1:-1;
  const edge=turn[u]*sign-(u==='x'?turn.width:turn.depth)/2;
  const middle=center(stairs)[v];
  const body=new Box3();
  function area(b:Box3) {
    return Math.max(0,Math.min(body.max.x,b.max.x)-Math.max(body.min.x,b.min.x))*
      Math.max(0,Math.min(body.max.z,b.max.z)-Math.max(body.min.z,b.min.z));
  }
  function surface(x:number,z:number) {
    const {y}=position;
    const c=cells.get(key(bin(x),bin(y),bin(z)));
    if (!c) return;
    body.min.set(x-radius,y,z-radius);
    body.max.set(x+radius,y,z+radius);
    const {min,max}=body;
    const inside=area(hole);
    if (inside>eps) {
      if (min[v]<hole.min[v]-eps || max[v]>hole.max[v]+eps ||
          (sign===1 ? max[u]>hole.max[u]+eps : min[u]<hole.min[u]-eps)) return;
      const back=sign===1?min[u]:-max[u];
      if (back<edge-eps && min[v]<middle-eps && max[v]>middle+eps) return;
    }
    // 以脚下最高接触面站立，允许鞋底跨相邻几级，但前缘每次最多升降一级。
    // 首层地坪连续，楼梯投影内只认可踏步支撑，不把梯下地面再计一次。
    let top=-Infinity, coverage=0;
    for (const b of c.support) {
      const t=b.max.y;
      if (t>y+rise+eps || t<y-1) continue;
      const size=area(b);
      if (size<=1e-12) continue;
      coverage+=size;
      top=Math.max(top,t);
    }
    if (y-first.base<=1) coverage-=inside;
    if (Math.abs(y-top)>rise+eps || coverage<4*radius*radius-eps) return;
    min.y=top+eps;
    max.y=top+height-eps;
    min.x+=eps;min.z+=eps;max.x-=eps;max.z-=eps;
    if (c.solid.some(b=>body.intersectsBox(b))) return;
    // 上行先抬高再平移，下行先平移再降低，补查两端之间扫过的头顶净空。
    if (Math.abs(y-top)>eps) {
      min.y=Math.max(y,top)+eps;
      max.y=Math.max(y,top)+height-eps;
      min.x+=Math.min(0,position.x-x);max.x+=Math.max(0,position.x-x);
      min.z+=Math.min(0,position.z-z);max.z+=Math.max(0,position.z-z);
      if (c.solid.some(b=>body.intersectsBox(b))) return;
    }
    return top;
  }
  if (surface(position.x,position.z)===undefined) throw new Error('漫游起点不可站立 '+start.id);

  function advance(axis:'x'|'z',delta:number) {
    if (!delta) return;
    const attempt=(d:number)=>axis==='x'?surface(position.x+d,position.z):surface(position.x,position.z+d);
    let next=attempt(delta);
    if (next===undefined) {
      let low=0,high=delta;
      for (let i=0;i<10;i++) {
        const mid=(low+high)/2, test=attempt(mid);
        if (test===undefined) high=mid;
        else {low=mid;next=test;}
      }
      delta=low;
    }
    if (next!==undefined) {
      position[axis]+=delta;
      position.y=next;
    }
  }
  function move(dx:number,dz:number) {
    if (!Number.isFinite(dx) || !Number.isFinite(dz)) throw new RangeError('无效的漫游位移');
    const n=Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/.05);
    for (let i=0;i<n;i++) {
      advance('x',dx/n);
      advance('z',dz/n);
    }
  }
  return {position,move};
}
