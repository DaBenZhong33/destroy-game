import type {ApartmentPart as Part} from '../world/apartment.ts';
import {structural} from './structure.ts';
import {openWindows} from '../world/windows.ts';

const overlap=(a:Part,b:Part)=>Math.min(
  (a.width+b.width)/2-Math.abs(a.x-b.x),
  (a.depth+b.depth)/2-Math.abs(a.z-b.z));
const touches=(a:Part,b:Part)=>overlap(a,b)>=-.011 && Math.abs(a.y-b.y)<=(a.height+b.height)/2+.011;
const rests=(a:Part,b:Part)=>overlap(a,b)>.001 && Math.abs(a.y-a.height/2-b.y-b.height/2)<.012;
const windowId=(p:Part)=>p.id.slice(0,p.id.lastIndexOf('/')+1);

function mount(p:Part, q:Part) {
  if (q===p || q.material==='glass' || q.material==='fabric' && p.material!=='fabric') return false;
  if (p.id.startsWith('shell/window/')) {
    if (q.kind==='wall') return p.material!=='glass' && touches(p,q);
    return q.id.startsWith(windowId(p)) && touches(p,q);
  }
  if (p.id.startsWith('shell/')) return q.kind==='wall' && touches(p,q);
  if (p.id.endsWith('/ceiling')) return q.kind==='floor' && rests(q,p);
  if (p.kind==='rail') {
    if (q.kind==='step') return p.id.startsWith(q.id+'/post/') && rests(p,q);
    return q.kind==='rail' && q.id.split('/')[2]===p.id.split('/')[2] && touches(p,q);
  }
  if (p.id.startsWith('120/lobby/')) return (q.kind==='wall' ||
    p.id.startsWith(q.id+'/') || q.id==='120/lobby/notice') && touches(p,q);
  if (p.id.includes('/shelf/')) return q.id.includes('/end/') && touches(p,q) || rests(p,q);
  return rests(p,q) || (p.id.startsWith(q.id+'/') && touches(p,q));
}

// 店面、雨棚和消防梯的模型在墙外，沿立面法线投影到最近的实际安装面。
function facadeAnchor(p:Part, walls:Part[]) {
  const east = p.x>-7.65 && p.z>7.55;
  const face = walls.filter(b=>b.id.startsWith(east?'shell/east':'shell/front'));
  const u = east?'z':'x', size = east?'depth':'width';
  const clamp = (v:number,c:number,w:number)=>Math.max(c-w/2,Math.min(c+w/2,v));
  let anchor=p, best=Infinity;
  for (const b of face) {
    const y=clamp(p.y,b.y,b.height), along=clamp(p[u],b[u],b[size]);
    const d=Math.hypot(y-p.y,along-p[u]);
    if (d>=best) continue;
    best=d;
    anchor={...p,x:east?b.x:along,y,z:east?along:b.z,width:.06,height:.06,depth:.06,
      [size]:Math.min(p[size],.85)};
  }
  return anchor;
}

export function mounts(parts:readonly Part[]) {
  const walls=parts.filter(p=>p.kind==='wall').flatMap(openWindows);
  const nodes=parts.filter(p=>!structural(p)).map(p=>{
    const exterior=p.id.startsWith('decor/');
    const probe=exterior?facadeAnchor(p,walls):p;
    const matches=exterior ? (b:Part)=>b.kind==='wall' && touches(probe,b) : (b:Part)=>mount(p,b);
    const anchors=parts.filter(matches);
    return {part:p,anchors,matches};
  });
  const anchors = new Set(nodes.flatMap(n=>n.anchors.map(p=>p.id)));
  function detached(missing:ReadonlySet<string>,remnants:ReadonlyMap<string,Part[]>,changedIds?:ReadonlySet<string>) {
    // 仅削掉装饰件自身、没有改变任何挂点时，装配链保持不变。
    if (changedIds && !Array.from(changedIds).some(id=>anchors.has(id))) return [];
    // 只认仍然接在固定实体上的装配链，脱离墙面的整扇窗不能靠框条互相支撑。
    const pending=new Set(nodes.filter(n=>n.anchors.length && !missing.has(n.part.id)));
    const fixed=new Set<Part>();
    let changed=true;
    while(changed) {
      changed=false;
      for (const n of pending) {
        if (!n.anchors.some(p=>!missing.has(p.id) && (structural(p) || fixed.has(p)) &&
          (!remnants.has(p.id) || remnants.get(p.id)!.some(n.matches)))) continue;
        pending.delete(n);
        fixed.add(n.part);
        changed=true;
      }
    }
    return Array.from(pending,n=>n.part);
  }
  return detached;
}
