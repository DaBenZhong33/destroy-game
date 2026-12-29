import type {Part} from '../engine/types.ts';

const eps=1e-6;
type Opening={wall:string;axis:'x'|'z';cross:'x'|'z';position:number;left:number;right:number;bottom:number;top:number};

// 普通模板的房间退让外墙，近处内衬不能把真实外窗封死。
// 仅在最近的平行墙上开采光洞；保留窗下墙、过梁、端柱与房门，不扩大通行路径。
export function daylight(parts:readonly Part[],windows:readonly Part[],base:number):Part[] {
  const walls=parts.filter(p=>p.kind==='wall' && /\/wall\/[012]$/.test(p.id));
  const cuts=new Map<Part,Opening[]>();
  for (const pane of [...windows].sort((a,b)=>a.id.localeCompare(b.id,'en'))) {
    const horizontal=pane.width>pane.depth,axis=horizontal?'x':'z',cross=horizontal?'z':'x';
    const size=horizontal?'width':'depth';
    const candidates=walls.filter(p=>(p.width>p.depth)===horizontal &&
      Math.abs(p[cross]-pane[cross])<2 &&
      Math.min(p[axis]+p[size]/2,pane[axis]+pane[size]/2)-
        Math.max(p[axis]-p[size]/2,pane[axis]-pane[size]/2)>.2);
    for (const wall of candidates) {
      const left=Math.max(wall[axis]-wall[size]/2+.1,pane[axis]-pane[size]/2);
      const right=Math.min(wall[axis]+wall[size]/2-.1,pane[axis]+pane[size]/2);
      const bottom=Math.max(base+.72,pane.y-pane.height/2);
      const top=Math.min(wall.y+wall.height/2-.12,pane.y+pane.height/2);
      if (right-left<.2 || top-bottom<.3) continue;
      const center=(left+right)/2,distance=Math.abs(wall[cross]-pane[cross]);
      if (candidates.some(p=>p!==wall && Math.abs(p[cross]-pane[cross])<distance-.12 &&
        center>p[axis]-p[size]/2 && center<p[axis]+p[size]/2)) continue;
      const opening:Opening={wall:wall.id,axis,cross,position:wall[cross],left,right,bottom,top};
      if (!cuts.has(wall)) cuts.set(wall,[]);
      cuts.get(wall)!.push(opening);
    }
  }
  const openings=[...cuts.values()].flat();
  return parts.flatMap(part=>{
    // 单张挂画不能跨在洞口上；整张移除，避免遗留错误承托。
    if (part.pixelPitch && openings.some(o=>o.wall.endsWith('/wall/2') &&
      part.id.startsWith(o.wall.slice(0,-7)+'/print/') && Math.abs(part[o.cross]-o.position)<.12 &&
      Math.min(part[o.axis]+(o.axis==='x'?part.width:part.depth)/2,o.right)-
        Math.max(part[o.axis]-(o.axis==='x'?part.width:part.depth)/2,o.left)>eps &&
      Math.min(part.y+part.height/2,o.top)-Math.max(part.y-part.height/2,o.bottom)>eps)) return [];
    const holes=cuts.get(part);
    if (!holes) return [part];
    let pieces=[part];
    for (const {axis,left,right,bottom,top} of holes) {
      const size=axis==='x'?'width':'depth';
      pieces=pieces.flatMap(p=>{
        const x0=p[axis]-p[size]/2,x1=p[axis]+p[size]/2,y0=p.y-p.height/2,y1=p.y+p.height/2;
        const a=Math.max(x0,left),b=Math.min(x1,right),c=Math.max(y0,bottom),d=Math.min(y1,top);
        if (b-a<=eps || d-c<=eps) return [p];
        return [[x0,x1,y0,c],[x0,x1,d,y1],[x0,a,c,d],[b,x1,c,d]]
          .filter(([lo,hi,low,high])=>hi-lo>eps && high-low>eps)
          .map(([lo,hi,low,high])=>({...p,[axis]:(lo+hi)/2,[size]:hi-lo,y:(low+high)/2,height:high-low}));
      });
    }
    return pieces.map((p,i)=>({...p,id:i?part.id+'/daylight/'+i:part.id}));
  });
}
