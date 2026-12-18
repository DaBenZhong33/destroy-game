import type { ApartmentPart as Part } from '../world/apartment.ts';
import { connected } from './connectivity.ts';
import { foundation, structural } from './structure.ts';

const eps = 1e-6;
type Joint = {from:Member; area:number; side:boolean; x0:number; x1:number; z0:number; z1:number};
type Member = {
  part:Part; boxes:Part[]; volume:number; x:number; z:number; joints:Joint[];
  anchored:boolean; bearing:boolean;
};

function member(part:Part, boxes:Part[]):Member {
  let volume = 0, mx = 0, mz = 0;
  for (const b of boxes) {
    const v = b.width*b.height*b.depth;
    volume += v;
    mx += b.x*v;
    mz += b.z*v;
  }
  const fixed = foundation(part);
  return {part,boxes,volume,x:mx/volume,z:mz/volume,joints:[],anchored:fixed,bearing:fixed};
}

// 只让有面积的承压面或同层侧向接缝传力。外墙嵌进楼板的部分视作搭接。
function link(a:Member,b:Member) {
  const p=a.part,q=b.part;
  if (2*Math.abs(p.x-q.x)>p.width+q.width+eps || 2*Math.abs(p.y-q.y)>p.height+q.height+eps ||
      2*Math.abs(p.z-q.z)>p.depth+q.depth+eps) return;
  for (const s of a.boxes) for (const t of b.boxes) {
    const x0=Math.max(s.x-s.width/2,t.x-t.width/2), x1=Math.min(s.x+s.width/2,t.x+t.width/2);
    const z0=Math.max(s.z-s.depth/2,t.z-t.depth/2), z1=Math.min(s.z+s.depth/2,t.z+t.depth/2);
    const dx=x1-x0, dz=z1-z0;
    if (dx < -eps || dz < -eps) continue;
    const dy=Math.min(s.y+s.height/2,t.y+t.height/2)-Math.max(s.y-s.height/2,t.y-t.height/2);
    if (dy < -eps) continue;
    if (dx>eps && dz>eps) {
      const [base,top] = s.y<t.y ? [a,b] : [b,a];
      if (base.part.kind==='step' || (dy>eps && top.part.kind!=='floor')) continue;
      top.joints.push({from:base,area:dx*dz,side:false,x0,x1,z0,z1});
      // 橱窗上方短过梁挂在已独立承压的楼板边缘，玻璃不承重。
      if (base.part.kind==='wall' && base.part.height<1.6 && top.part.kind==='floor') {
        base.joints.push({from:top,area:dx*dz,side:true,x0,x1,z0,z1});
      }
    } else if (dy>eps && p.kind===q.kind && p.kind!=='step' && !foundation(p) && !foundation(q)) {
      const area=dy*Math.max(dx,dz);
      if (area<=eps) continue;
      a.joints.push({from:b,area,side:true,x0,x1,z0,z1});
      b.joints.push({from:a,area,side:true,x0,x1,z0,z1});
    }
  }
}

function supported(node:Member, allowSide:boolean) {
  let capacity=0, left=Infinity, right=-Infinity, front=Infinity, back=-Infinity;
  for (const j of node.joints) {
    if (!j.from.anchored) continue;
    if (j.side && (!allowSide || (j.from.part.kind===node.part.kind && !j.from.bearing))) continue;
    // 容量单位为等效支承体积。水平接缝只能由直接承压的构件向外挑一跨。
    capacity+=j.area*(j.side ? 2.6 : 11);
    left=Math.min(left,j.x0); right=Math.max(right,j.x1);
    front=Math.min(front,j.z0); back=Math.max(back,j.z1);
  }
  if (capacity<node.volume) return false;
  const offset = Math.hypot(Math.max(0,left-node.x,node.x-right), Math.max(0,front-node.z,node.z-back));
  const reach = node.part.kind==='floor' ? 2.15 : 1.32;
  return offset<=reach && capacity>=node.volume*(1+offset/reach);
}

// 从真实地基向上传递；孤立构件不能互相证明有支撑。无时间项，只有几何变化才调用。
export function unsupported(parts:readonly Part[], missing:ReadonlySet<string>, remnants:ReadonlyMap<string,Part[]>) {
  const nodes:Member[]=[];
  for (const part of parts) {
    if (missing.has(part.id) || !structural(part)) continue;
    const boxes=remnants.get(part.id);
    for (const group of boxes ? connected(boxes) : [[part]]) nodes.push(member(part,group));
  }
  for(let i=0;i<nodes.length;i++) for(let j=0;j<i;j++) link(nodes[i],nodes[j]);
  let changed = true;
  while (changed) {
    changed=false;
    for (const n of nodes) {
      if (n.bearing) continue;
      if (supported(n,false)) {
        n.bearing=n.anchored=true;
        changed=true;
      } else if (!n.anchored && supported(n,true)) {
        n.anchored=true;
        changed=true;
      }
    }
  }
  return nodes.filter(n=>!n.anchored);
}
