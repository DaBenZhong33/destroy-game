import {assertPitch,pitch} from '../engine/pitch.ts';
import {axes,interval,occupancy} from '../engine/occupancy.ts';
import type { Part as ApartmentPart } from '../engine/types.ts';
import {materials} from '../engine/materials.ts';
import type { Point } from './damage.ts';
import {groundPart} from './structure.ts';

type Axis = keyof Point;
export type Cut = Point & { radius: number; depth?: number; axis?: Axis; released?: true; single?: true; slice?: number; thin?: true };
const size = { x: 'width', y: 'height', z: 'depth' } as const;
const ground = {hardness:7, radius:.075, depth:.072, pulseDepth:.082};

export function thicknessAxis(part: ApartmentPart): Axis {
  if (part.kind === 'step') return 'z';
  if (part.kind === 'floor' || part.height < Math.min(part.width, part.depth)) return 'y';
  return part.width < part.depth ? 'x' : 'z';
}

function sliceIndex(part:ApartmentPart,box:ApartmentPart) {
  const exact=part.profile!.indexOf(box);
  return exact>=0 ? exact : part.profile!.findIndex(b=>axes.every(a=>interval(b,box,a)));
}

export function chiselCut(part: ApartmentPart, point: Point, dir: Point, single = false, hit = part): Cut {
  let axis = thicknessAxis(part);
  let alignment = 0;
  // 只在射线真正进入的面上选法线，斜着敲坑壁也能向侧面扩孔。
  for (const a of ['x','y','z'] as const) {
    if (Math.abs(dir[a]) > alignment && Math.abs(point[a] - hit[a] + Math.sign(dir[a])*hit[size[a]]/2) < 1e-5) {
      axis = a;
      alignment = Math.abs(dir[a]);
    }
  }
  if (single || groundPart(part)) {
    const inside = (a: Axis) => {
      const r = hit[size[a]]/2 - 1e-6;
      return Math.min(hit[a]+r, Math.max(hit[a]-r, point[a]+dir[a]*1e-6));
    };
    const cell: Cut = {x:inside('x'),y:inside('y'),z:inside('z'),radius:.075,axis,depth:pitch,single:true};
    // 垂布与包边可能搭接，同一坐标不足以标识射线先碰到的那一格。
    if (part.profile && hit!==part) cell.slice=sliceIndex(part,hit);
    return groundPart(part) ? {...cell,depth:ground.depth,thin:true} : cell;
  }
  return retune(part,{x:point.x,y:point.y,z:point.z,axis,radius:0});
}

// 跨材料命中共享锤心与法线，不把较软材料的挖掘范围传给后面的硬件。
export function retune(part: ApartmentPart,cut:Cut):Cut {
  if (cut.single) return cut;
  if (groundPart(part)) return {...cut,radius:ground.radius,depth:ground.depth,thin:true};
  const {radius,depth} = materials[part.material];
  const {thin,...center} = cut;
  return {...center,radius:Math.max(radius,pitch*1.12),depth:Math.max(depth,pitch*.82)};
}

export function areaCut(part:ApartmentPart, {x,y,z}:Point):Cut {
  const terrain = groundPart(part);
  const radius = 1.16 + (4-(terrain ? ground : materials[part.material]).hardness)*.17;
  if (terrain) {
    // 紧贴地面的物体受击也能震伤表层；直接追击坑底时保留真实落点。
    const top = part.y+part.height/2;
    if (y>top && y-top<=.32) y=top;
    return {x,y,z,radius,axis:'y',depth:ground.pulseDepth,thin:true};
  }
  return {x,y,z,radius,axis:'y',depth:radius};
}

// 以世界坐标扰动边缘，同一击跨分区、读档重算时保持一致。
function edge(angle: number, phase: number) {
  return 1 + .13 * Math.sin(3 * angle + phase) + .10 * Math.sin(7 * angle - phase)
    + .07 * Math.sin(16 * angle + phase);
}

type Emit = (x:number,y:number,z:number,cell: Pick<ApartmentPart,'width'|'height'|'depth'>) => void;
export function carve(part: ApartmentPart, cuts: readonly Cut[], resolution = pitch,
                      removed?: Emit, initial?: readonly ApartmentPart[]): ApartmentPart[] {
  assertPitch(resolution);
  if (part.grid) assertPitch(part.grid.pitch);
  const solids = initial ?? part.profile ?? [part];
  if (!cuts.length || part.protected) return [...solids];
  return solids.flatMap(b=>{
    const n=groundPart(part)?'y':thicknessAxis(part.profile?b:part);
    if (!part.profile) return carveBox(b,n,cuts,removed);
    const index=sliceIndex(part,b);
    const local=cuts.filter(c=>c.slice===undefined || c.slice===index);
    if (!local.length) return [b];
    return carveBox(b,n,local,local.at(-1)===cuts.at(-1)?removed:undefined);
  });
}

function carveBox(part:ApartmentPart,n:Axis,cuts:readonly Cut[],removed?:Emit):ApartmentPart[] {
  const u = n === 'x' ? 'z' : 'x', v = n === 'y' ? 'z' : 'y';
  const axes=occupancy(part), a=axes[u], b=axes[v], d=axes[n];
  const cols=a.count, rows=b.count, layers=d.count;
  // 掩码按 30 层分页，绝不为了容纳厚构件拉伸格距。
  if (layers>30) {
    const result:ApartmentPart[]=[];
    for (let k=0;k<layers;k+=30) {
      const low=d.surface(k), high=d.surface(Math.min(k+30,layers));
      result.push(...carveBox({...part,[n]:(low+high)/2,[size[n]]:high-low},n,cuts,removed));
    }
    return result;
  }
  const empty=(1<<layers)-1;
  let grid: Uint32Array | undefined;
  function mark(i:number,j:number,mask:number,last:boolean) {
    if (!mask) return;
    grid ??= new Uint32Array(cols*rows);
    const index=j*cols+i;
    if (last && removed) {
      const fresh=mask & ~grid[index];
      for (let k=0;k<layers;k++) if (fresh & (1<<k)) {
        const x=a.sample(i), y=b.sample(j), z=d.sample(k);
        removed(n==='x'?z:x,n==='y'?z:y,n==='z'?z:n==='y'?y:x,
          {width:pitch,height:pitch,depth:pitch});
      }
    }
    grid[index]|=mask;
  }
  const dents=new Set<number>();
  for (const [ordinal,c] of cuts.entries()) {
    const last=ordinal===cuts.length-1;
    if (c.single) {
      const i=a.index(c[u]), j=b.index(c[v]), k=d.index(c[n]);
      if (i<0 || i>=cols || j<0 || j>=rows || k<0 || k>=layers) continue;
      // 地面同格第二锤才移除实体。第一锤只记切口，读档可续凿。
      const key=(j*cols+i)*layers+k;
      if (c.thin && !dents.has(key)) { dents.add(key); continue; }
      mark(i,j,1<<k,last);
      continue;
    }
    const normal = Math.max(0, Math.abs(c[n] - part[n]) - part[size[n]] / 2);
    const r2 = c.radius ** 2 - (c.depth ? 0 : normal ** 2);
    if (!(r2 > 0) || !(c.radius > 0)) continue;
    const reach = Math.sqrt(r2 * 1.3);
    const i0=Math.max(0,a.index(c[u]-reach)), j0=Math.max(0,b.index(c[v]-reach));
    const i1=Math.min(cols,a.index(c[u]+reach)+1), j1=Math.min(rows,b.index(c[v]+reach)+1);
    for (let j=j0;j<j1;j++) for (let i=i0;i<i1;i++) {
      const dx=a.sample(i)-c[u], dy=b.sample(j)-c[v], d2=dx*dx+dy*dy;
      if (d2>r2*1.3) continue;
      const limit=edge(Math.atan2(dy,dx),c[u]+c[v]);
      if (d2>r2*limit) continue;
      if (!c.depth) { mark(i,j,empty,last); continue; }
      const inv=1/c.depth**2-1/r2;
      const lateral=d2/r2+(c.axis===u?dx*dx:c.axis===v?dy*dy:0)*inv;
      let mask=0;
      for (let k=0;k<layers;k++) {
        if (c.thin && c.axis==='y' && c.y>=d.surface(k+1)+1e-6) continue;
        const dz=d.sample(k)-c[n];
        if (lateral+dz*dz*(c.axis===n?1/c.depth**2:1/r2)<=limit) mask|=1<<k;
      }
      mark(i,j,mask,last);
    }
  }
  if (!grid) return [part];
  // 从每个未处理的实心格向右、再向上延伸；标记已合并区域，不为单格创建物理对象。
  const boxes: ApartmentPart[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols;) {
      const mask = grid[j * cols + i];
      if (mask === empty) { i++; continue; }
      let right = i + 1, top = j + 1;
      while (right < cols && grid[j * cols + right] === mask) right++;
      extend: while (top < rows) {
        for (let k = i; k < right; k++) if (grid[top * cols + k] !== mask) break extend;
        grid.fill(empty, top * cols + i, top * cols + right);
        top++;
      }
      const box = {...part};
      box[u]=(a.surface(i)+a.surface(right))/2;
      box[v]=(b.surface(j)+b.surface(top))/2;
      box[size[u]]=a.surface(right)-a.surface(i);
      box[size[v]]=b.surface(top)-b.surface(j);
      if (!mask) boxes.push(box);
      else for (let k=0;k<layers;) {
        if (mask & (1 << k)) { k++; continue; }
        const start = k++;
        while (k<layers && !(mask & (1 << k))) k++;
        boxes.push({...box,[n]:(d.surface(start)+d.surface(k))/2,[size[n]]:d.surface(k)-d.surface(start)});
      }
      i = right;
    }
  }
  return boxes;
}
