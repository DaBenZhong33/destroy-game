import type {Rect} from '../city/structureRecord.ts';

const eps=1e-7;
export const intersects=(a:Rect,b:Rect)=>a.x0<b.x1-eps && b.x0<a.x1-eps && a.z0<b.z1-eps && b.z0<a.z1-eps;
export const contains=(a:Rect,b:Rect)=>a.x0<=b.x0+eps && a.x1>=b.x1-eps && a.z0<=b.z0+eps && a.z1>=b.z1-eps;
export const center=(a:Rect)=>({x:(a.x0+a.x1)/2,z:(a.z0+a.z1)/2});
export const pad=(a:Rect,d:number)=>({x0:a.x0-d,x1:a.x1+d,z0:a.z0-d,z1:a.z1+d});
export type Point={x:number;z:number};

// 10 cm 格。按 V2.11 互不重叠的板带累加覆盖面积，不能把凹角、台阶或细缝填平。
export function floorGrid(deck:Rect[],fixed:Rect[]) {
  const x0=Math.floor(Math.min(...deck.map(t=>t.x0))*10), z0=Math.floor(Math.min(...deck.map(t=>t.z0))*10);
  const w=Math.ceil(Math.max(...deck.map(t=>t.x1))*10)-x0+1;
  const h=Math.ceil(Math.max(...deck.map(t=>t.z1))*10)-z0+1;
  const size=w*h;
  const min=(x:number)=>Math.floor(x*10+eps);
  const max=(x:number)=>Math.ceil(x*10-eps);
  const area=new Float64Array(size);
  for (const t of deck) for (let j=min(t.z0);j<max(t.z1);j++) {
    const dz=Math.min(t.z1*10,j+1)-Math.max(t.z0*10,j);
    for (let i=min(t.x0);i<max(t.x1);i++) {
      area[(j-z0)*w+i-x0]+=dz*(Math.min(t.x1*10,i+1)-Math.max(t.x0*10,i));
    }
  }
  // 缺板格数量的前缀和，供分房和路径查询。
  const bad=new Int32Array(size);
  for (let j=1;j<h;j++) for (let i=1;i<w;i++) {
    const k=j*w+i;
    bad[k]=bad[k-1]+bad[k-w]-bad[k-w-1]+Number(Math.abs(1-area[k-w-1])>eps);
  }
  function solid(a:number,b:number,c:number,d:number) {
    return a>=0 && c<w && b>=0 && d<h &&
      bad[d*w+c]-bad[d*w+a]-bad[b*w+c]+bad[b*w+a]===0;
  }
  function fits(t:Rect) {
    return solid(min(t.x0)-x0,min(t.z0)-z0,max(t.x1)-x0,max(t.z1)-z0) &&
      !fixed.some(r=>intersects(t,r));
  }
  const available=new Uint8Array(size);
  for (let j=4;j<h-4;j++) for (let i=4;i<w-4;i++) {
    available[j*w+i]=Number(solid(i-4,j-4,i+4,j+4));
  }
  function block(mask:Uint8Array,r:Rect) {
    const a=Math.max(0,min(r.x0-.32)+1-x0), c=Math.min(w,max(r.x1+.32)-x0);
    if (a>=c) return;
    const end=Math.min(h,max(r.z1+.32)-z0);
    for (let j=Math.max(0,min(r.z0-.32)+1-z0);j<end;j++) mask.fill(0,j*w+a,j*w+c);
  }
  for (const r of fixed) block(available,r);

  const index=({x,z}:Point)=>(Math.round(z*10)-z0)*w+Math.round(x*10)-x0;
  const point=(i:number)=>({x:(i%w+x0)/10,z:(Math.floor(i/w)+z0)/10});
  const queue=new Int32Array(size), parent=new Int32Array(size);
  const neighbors=[1,-1,w,-w];
  // 每次试放后验证所有目标，失败则丢弃试放；最终只输出折点。
  function routes(blocks:Rect[],targets:Point[],trace=false) {
    const mask=available.slice();
    for (const r of blocks) block(mask,r);
    const ends=targets.map(index);
    if (targets.some((p,i)=>!mask[ends[i]] || Math.abs(point(ends[i]).x-p.x)>.051)) return null;
    const root=ends[0];
    queue[0]=root;
    mask[root]=2;
    for (let i=0,n=1;i<n;i++) {
      const at=queue[i];
      for (const step of neighbors) {
        const next=at+step;
        if (mask[next]!==1) continue;
        mask[next]=2;
        queue[n++]=next;
        parent[next]=at;
      }
    }
    if (ends.some(k=>mask[k]!==2)) return null;
    return trace ? ends.map(k=>{
      const path=[point(k)];
      while (k!==root) {
        const step=parent[k]-k;
        k+=step;
        if (k===root || parent[k]-k!==step) path.push(point(k));
      }
      return path.reverse();
    }) : [];
  }
  return {fits,routes,span:Math.max(w,h)};
}
