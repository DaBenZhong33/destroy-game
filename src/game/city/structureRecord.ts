import type {Part} from '../engine/types.ts';
import {shopTop,type SamplePlan} from './sample.ts';
import {sampleScene,type StreetScene} from './types.ts';
import type {Building} from './types.ts';

export type Rect={x0:number;x1:number;z0:number;z1:number};
export function core(b:Building,plan:SamplePlan) {
  const xs=b.rings[0].map(p=>p[0]), zs=b.rings[0].map(p=>p[1]);
  const x=(Math.min(...xs)+Math.max(...xs))/2, z=(Math.min(...zs)+Math.max(...zs))/2;
  const alongX=Math.max(...xs)-Math.min(...xs)>Math.max(...zs)-Math.min(...zs);
  function rect(u:number,v:number,w:number,d:number) {
    const [a,c,dx,dz]=alongX ? [x+u,z+v,w/2,d/2] : [x+v,z+u,d/2,w/2];
    return {x0:a-dx,x1:a+dx,z0:c-dz,z1:c+dz};
  }
  const holes=[{type:'stairs',...rect(0,0,4.1,2)}];
  if (plan.record.floors.value>=7) holes.push({type:'lift',...rect(0,3,2,2)});
  const beams=[-1,1].map(s=>rect(0,s*1.16,4.96,.28));
  const columns=[-1,1].flatMap(s=>[-1,1].map(t=>rect(t*2.31,s*1.16,.34,.28)));
  return {holes,beams,columns};
}

export const bearingMember = (p:Part) => !!p.role && !['trim','door','window'].includes(p.role);
export const carries = (a:Part,b:Part) => !bearingMember(b) ||
  (bearingMember(a) && (a.id===b.id || a.y-a.height/2<=b.y-b.height/2+1e-6));

export function levels({record:{height,floors}}:SamplePlan) {
  const rise=(height.value-shopTop)/(floors.value-1);
  return Array.from({length:floors.value},(_,i)=>({
    level:i+1, base:i ? shopTop+(i-1)*rise : .16,
    top:i+1===floors.value ? height.value : shopTop+i*rise,
  }));
}

// 两个承重件须有接触面。安装间隙只适用于附件，附件不能反向承托结构。
export function contacts(parts:readonly Part[], visit:(a:Part,b:Part)=>void) {
  const sorted=[...parts].sort((a,b)=>(a.y-a.height/2)-(b.y-b.height/2));
  // 同层扫描只读紧凑的数值列，水平接近时才取出原件。保留原排序和浮点判据。
  const bounds=new Float64Array(sorted.length*5);
  for (let i=0,k=0;i<sorted.length;i++) {
    const b=sorted[i];
    bounds[k++]=b.y-b.height/2;
    bounds[k++]=b.x;
    bounds[k++]=b.width;
    bounds[k++]=b.z;
    bounds[k++]=b.depth;
  }
  for (const [i,a] of sorted.entries()) {
    const top=a.y+a.height/2+.040001, ax=a.x, az=a.z, w=a.width, d=a.depth;
    for (let j=i+1,k=j*5;j<sorted.length;j++,k+=5) {
      if (bounds[k]>top) break;
      const x=(w+bounds[k+2])/2-Math.abs(ax-bounds[k+1]);
      if (x<-.040001) continue;
      const z=(d+bounds[k+4])/2-Math.abs(az-bounds[k+3]);
      if (z<-.040001) continue;
      const b=sorted[j];
      const y=(a.height+b.height)/2-Math.abs(a.y-b.y);
      if (a.id===b.id || (bearingMember(a) && bearingMember(b))) {
        if (Math.min(x,y,z)<-1e-6 || Number(x>1e-6)+Number(y>1e-6)+Number(z>1e-6)<2) continue;
      }
      visit(a,b);
    }
  }
}

export function structureRecord(b:Building,plan:SamplePlan, parts:readonly Part[], layout:StreetScene=sampleScene) {
  const {id,pieces,height,floors}=plan.record;
  const stories=levels(plan);
  const {holes}=core(b,plan);
  const members=parts.map(p=>{
    if (!p.id.startsWith('front/'+id+'/') || !p.role) throw new Error('未登记的结构部件 '+p.id);
    const level=p.role==='foundation' ? 0 :
      stories.find(s=>p.y+(p.role==='slab' ? p.height/2 : 0)<s.top-1e-6)?.level ?? stories.length;
    const doorway=p.doorway;
    return {id:p.id,level,role:p.role,material:p.material,box:[p.x,p.y,p.z,p.width,p.height,p.depth],
      ...(doorway && {doorway:[doorway.x,doorway.y,doorway.z,doorway.width,doorway.height,doorway.depth]}),
      supports:[] as string[]};
  });
  const byId=new Map(members.map(p=>[p.id,p]));
  if (byId.size!==parts.length) throw new Error('重复结构编号 '+id);
  contacts(parts,(a,b)=>{
    if (carries(a,b)) byId.get(b.id)!.supports.push(a.id);
    if (carries(b,a)) byId.get(a.id)!.supports.push(b.id);
  });
  return {id,layout,source:{pieces,height,floors},
    structure:{method:'template',confidence:'low',source:'orchard-frame-1'},
    stories:stories.map(s=>({...s,holes:s.level===1?[]:holes,
      entrances:members.filter(p=>p.level===s.level && p.role==='door').map(p=>p.id)})),
    members};
}
