import {Color} from 'three/webgpu';
import type {BuildingRole} from '../engine/types.ts';
import {prepare} from '../gameplay/walk.ts';
import {bedrock} from '../destruction/assemblies.ts';
import type {frontage, StreetFront} from '../world/frontage.ts';
import {core,levels,type Rect} from './structureRecord.ts';
import type {WallPath,SamplePlan} from './sample.ts';
import type {Building} from './types.ts';

export type Edge={f:StreetFront; path:WallPath};
const thickness=.28, eps=1e-6;
const sorted=(values:number[])=>[...new Set(values)].sort((a,b)=>a-b);

// 同一条边的首尾从原角点量距，中段按测绘方向阶梯采样。凸角优先保留临街面。
function perimeter(edges:Edge[]) {
  const strips:{edge:Edge;rect:Rect;horizontal:boolean;direction:number;origin:number;scale:number}[]=[];
  for (const edge of edges) {
    const {f,path}=edge;
    const horizontal=Math.abs(f.tx)>Math.abs(f.tz);
    const [axis,cross]=horizontal?[0,1]:[1,0];
    const origin=path.start[axis], end=path.end[axis];
    const direction=Math.sign(end-origin), scale=Math.abs(end-origin)/f.length;
    const normal=horizontal?-direction:direction;
    const count=Math.max(2,Math.ceil(f.length/(scale>.999?3.2:.14)));
    // 两侧始终从较小坐标插值，反向只改变取段顺序，避免浮点端面不一致。
    const [low,high]=direction>0?[path.start,path.end]:[path.end,path.start];
    const at=(i:number)=>low[axis]+(high[axis]-low[axis])*i/count;
    for (let k=0;k<count;k++) {
      const i=direction>0?k:count-1-k;
      const side=low[cross]+(high[cross]-low[cross])*i/(count-1);
      const lo=at(i),hi=at(i+1);
      const left=side+Math.min(0,normal*thickness),right=side+Math.max(0,normal*thickness);
      const rect=horizontal?{x0:lo,x1:hi,z0:left,z1:right}:{x0:left,x1:right,z0:lo,z1:hi};
      strips.push({edge,rect,horizontal,direction,origin,scale});
    }
  }
  // 按优先级从后续墙段中扣除已占据的矩形，斜边与短边也只登记一次。
  const result:typeof strips=[];
  for (const strip of strips.sort((a,b)=>Number(!!b.edge.path.front)-Number(!!a.edge.path.front))) {
    let free=[strip.rect];
    for (const {rect:r} of result) free=free.flatMap(p=>subtract(p,r));
    for (const rect of free) result.push({...strip,rect});
  }
  return result;
}

function subtract(p:Rect,r:Rect) {
  const x0=Math.max(p.x0,r.x0), x1=Math.min(p.x1,r.x1);
  const z0=Math.max(p.z0,r.z0), z1=Math.min(p.z1,r.z1);
  if (x1-x0<eps || z1-z0<eps) return [p];
  return [{...p,x1:x0},{...p,x0:x1},{x0,x1,z0:p.z0,z1:z0},{x0,x1,z0:z1,z1:p.z1}]
    .filter(q=>q.x1-q.x0>eps && q.z1-q.z0>eps);
}

// 在墙内沿实际盒边界扫出连续板带，凹进处由源环排除。各层复用同一组带。
function interior(b:Building,walls:Rect[]) {
  const inside=prepare(b), zs=sorted(walls.flatMap(r=>[r.z0,r.z1])), spans:Rect[]=[];
  for(let i=1;i<zs.length;i++) {
    const z0=zs[i-1],z1=zs[i],z=(z0+z1)/2;
    if (z1-z0<eps) continue;
    const row=walls.filter(r=>z>r.z0 && z<r.z1).sort((a,b)=>a.x0-b.x0);
    for (let j=1;j<row.length;j++) {
      const x0=row[j-1].x1,x1=row[j].x0;
      if (x1-x0<eps || !inside((x0+x1)/2,z,0)) continue;
      const prev=spans.find(s=>s.x0===x0 && s.x1===x1 && s.z1===z0);
      if (prev) prev.z1=z1;
      else spans.push({x0,x1,z0,z1});
    }
  }
  return spans;
}

export function buildFrame(layer:ReturnType<typeof frontage>,b:Building,plan:SamplePlan,edges:Edge[]) {
  const stories=levels(plan), {holes,beams,columns}=core(b,plan);
  const strips=perimeter(edges), deck=interior(b,strips.map(s=>s.rect));
  function block(role:BuildingRole,r:Rect,base:number,top:number,face:string=role,
                 paint='#98938b',brick=false,axis?:'x'|'z',out=1,
                 material:'concrete'|'brick'|'metal' = brick ? 'brick' : 'concrete') {
    const tint=new Color(paint);
    const body=brick?tint.clone().multiplyScalar(.66):tint;
    const part=layer.add(b.id+'/'+face,{role,x:(r.x0+r.x1)/2,z:(r.z0+r.z1)/2,y:(top+base)/2,
      width:r.x1-r.x0,depth:r.z1-r.z0,height:top-base,color:tint.getHex(),material},
      (batch,p)=>{
        batch.trim.add(p.x,p.y,p.z,p.width,p.height,p.depth,body);
        if (!brick) return;
        const horizontal=axis==='x', half=(horizontal?p.width:p.depth)/2;
        const surface=(horizontal?p.z:p.x)+out*(horizontal?p.depth:p.width)/2;
        const exterior=horizontal?(out>0?r.z1:r.z0):(out>0?r.x1:r.x0);
        if (Math.abs(exterior-surface)>eps) return;
        const v=surface+out*.0015, bottom=p.y-p.height/2;
        const du=horizontal?out:-out, u=(horizontal?p.x:p.z)*du;
        const dx=horizontal?half*du:0, dz=horizontal?0:half*du;
        const x=horizontal?p.x:v, z=horizontal?v:p.z;
        batch.walls.quad(x-dx,z-dz,x+dx,z+dz,bottom,p.height,tint,undefined,
          [(u-half)/3.52,(bottom+.04)/3.6,(u+half)/3.52,(bottom+p.height+.04)/3.6]);
      });
    if (role==='ground'||role==='slab'||role==='roof'||role==='foundation') part.kind='floor';
  }
  for (const {edge:{f,path:{front:run}},rect:r,horizontal,direction,origin,scale} of strips) {
    block('foundation',r,bedrock,-.04);
    const ys=sorted([-.04,...stories.map(s=>s.top),...f.openings.flatMap(o=>[o.bottom,o.top])]);
    for(let i=1;i<ys.length;i++) {
      const y=ys[i-1], top=ys[i], mid=(y+top)/2;
      let wall=[r];
      for (const o of f.openings) {
        const threshold=top===.16 && o.bottom===.16;
        if (!threshold && (mid<=o.bottom || mid>=o.top)) continue;
        const a=origin+direction*scale*o.left,c=origin+direction*scale*o.right;
        const hole=horizontal?{...r,x0:Math.min(a,c),x1:Math.max(a,c)}:{...r,z0:Math.min(a,c),z1:Math.max(a,c)};
        if (threshold) {
          const tile={x0:Math.max(r.x0,hole.x0),x1:Math.min(r.x1,hole.x1),
            z0:Math.max(r.z0,hole.z0),z1:Math.min(r.z1,hole.z1)};
          if (tile.x1-tile.x0>eps && tile.z1-tile.z0>eps) block('ground',tile,y,top);
        }
        wall=wall.flatMap(p=>subtract(p,hole));
      }
      for (const p of wall) block('wall',p,y,top,run?.face.id??'side',run?.color??'#847c72',
        run?.face.material.value==='砖',horizontal?'x':'z',horizontal?direction:-direction);
    }
  }
  // 限制单件跨度，使切削、存档和重建沿用小盒网格。
  const bays:Rect[]=[];
  for(const r of deck) {
    const nx=Math.ceil((r.x1-r.x0)/4),nz=Math.ceil((r.z1-r.z0)/4);
    const dx=(r.x1-r.x0)/nx,dz=(r.z1-r.z0)/nz;
    for(let i=0;i<nx;i++) for(let j=0;j<nz;j++) {
      bays.push({x0:r.x0+i*dx,x1:r.x0+(i+1)*dx,z0:r.z0+j*dz,z1:r.z0+(j+1)*dz});
    }
  }
  for(const r of bays) {
    block('foundation',r,bedrock,-.04);
    block('ground',r,-.04,.16);
    block('roof',r,b.height-.18,b.height,'roof','#77736d');
  }
  let cut=bays;
  for(const hole of holes) cut=cut.flatMap(r=>subtract(r,hole));
  for(const s of stories) {
    if (s.level>1) for(const r of cut) block('slab',r,s.base-.18,s.base);
    for(const r of columns) block('column',r,s.base,s.top-.46);
    for(const [index,r] of beams.entries()) {
      // 每栋样本首层保留一根可复验钢梁，作为正式金属屈服与断裂路径。
      if (s.level===1 && index===0) block('beam',r,s.top-.46,s.top-.18,'beam','#4c5658',false,undefined,1,'metal');
      else block('beam',r,s.top-.46,s.top-.18);
    }
  }
}
