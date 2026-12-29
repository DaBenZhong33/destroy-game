import type { Part as ApartmentPart } from '../engine/types.ts';
import {materials} from '../engine/materials.ts';
import type { Point } from './damage.ts';
import {groundPart} from './structure.ts';

type Axis = keyof Point;
export type Cut = Point & { radius: number; depth?: number; axis?: Axis; released?: true; single?: true; thin?: true };
const size = { x: 'width', y: 'height', z: 'depth' } as const;
const ground = {hardness:7, radius:.075, depth:.026, pulseDepth:.085, layer:.025};

export function thicknessAxis(part: ApartmentPart): Axis {
  if (part.kind === 'step') return 'z';
  if (part.kind === 'floor' || part.height < Math.min(part.width, part.depth)) return 'y';
  return part.width < part.depth ? 'x' : 'z';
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
  if (single) {
    const inside = (a: Axis) => {
      const r = hit[size[a]]/2 - 1e-6;
      return Math.min(hit[a]+r, Math.max(hit[a]-r, point[a]+dir[a]*1e-6));
    };
    const cell: Cut = {x:inside('x'),y:inside('y'),z:inside('z'),radius:.075,axis,depth:.05,single:true};
    return groundPart(part) ? {...cell,depth:ground.layer,thin:true} : cell;
  }
  return retune(part,{x:point.x,y:point.y,z:point.z,axis,radius:0});
}

// 跨材料命中共享锤心与法线，不把较软材料的挖掘范围传给后面的硬件。
export function retune(part: ApartmentPart,cut:Cut):Cut {
  if (cut.single) return cut;
  if (groundPart(part)) return {...cut,radius:ground.radius,depth:ground.depth,thin:true};
  const {radius,depth} = materials[part.material];
  const pitch = part.grid?.pitch ?? 0;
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
export function carve(part: ApartmentPart, cuts: readonly Cut[], resolution = .1,
                      removed?: Emit, initial?: readonly ApartmentPart[]): ApartmentPart[] {
  initial ??= part.profile;
  if (!cuts.length || part.protected) return initial ? [...initial] : [part];
  resolution = part.grid?.pitch ?? part.pixelPitch ?? resolution;
  if (!Number.isFinite(resolution) || resolution <= 0) throw new RangeError('切割精度必须为正数');
  // 旧档先按原网格还原，续凿只在剩余实体上按竖向薄层切削，窄路缘也不例外。
  const firstThin = cuts.findIndex(c=>c.thin);
  if (firstThin>0) {
    initial = carve(part,cuts.slice(0,firstThin),resolution,undefined,initial);
    cuts = cuts.slice(firstThin);
  }
  const n = firstThin>=0 ? 'y' : thicknessAxis(part);
  // 动态残骸的旧断边可能不在网格线上。只在各实心盒内部切割，不回填原缺口。
  if (initial) return initial.flatMap(b => carveBox(b,part.profile ? thicknessAxis(b) : n,cuts,resolution,removed));
  return carveBox(part,n,cuts,resolution,removed);
}

function carveBox(part: ApartmentPart, n: Axis, cuts: readonly Cut[], resolution:number, removed?: Emit) {
  const u = n === 'x' ? 'z' : 'x', v = n === 'y' ? 'z' : 'y';
  const width = part[size[u]], height = part[size[v]];
  const left = part[u] - width / 2, bottom = part[v] - height / 2;
  const cols = Math.max(1, Math.round(width / resolution)), rows = Math.max(1, Math.round(height / resolution));
  const du = width / cols, dv = height / rows;
  // 每列用位掩码保存厚度方向的空格。共振和旧版切口仍整列贯穿。
  const thickness = part[size[n]], front = part[n] - thickness / 2;
  const layer = cuts[0].thin ? ground.layer : part.grid?.pitch ?? .05;
  const layers = cuts.some(c=>c.depth) ? Math.min(30,Math.max(1,Math.round(thickness/layer))) : 1;
  const dn = thickness / layers, empty = (1 << layers) - 1;
  const cell = {width:n==='x'?dn:du,height:n==='y'?dn:dv,depth:n==='z'?dn:n==='y'?dv:du};
  let grid: Uint32Array | undefined;
  for (const [ordinal,c] of cuts.entries()) {
    if (c.single) {
      const i = Math.floor((c[u]-left)/du), j = Math.floor((c[v]-bottom)/dv), k = Math.floor((c[n]-front)/dn);
      if (i<0 || i>=cols || j<0 || j>=rows || k<0 || k>=layers) continue;
      const index = j*cols+i;
      grid ??= new Uint32Array(cols*rows);
      if (removed && ordinal===cuts.length-1 && !(grid[index] & (1<<k))) {
        const x=left+(i+.5)*du, y=bottom+(j+.5)*dv, z=front+(k+.5)*dn;
        removed(n==='x'?z:x,n==='y'?z:y,n==='z'?z:n==='y'?y:x,cell);
      }
      grid[index] |= 1<<k;
      continue;
    }
    const normal = Math.max(0, Math.abs(c[n] - part[n]) - part[size[n]] / 2);
    const r2 = c.radius ** 2 - (c.depth ? 0 : normal ** 2);
    if (!(r2 > 0) || !(c.radius > 0)) continue;
    const reach = Math.sqrt(r2 * 1.3);
    const i0 = Math.max(0, Math.floor((c[u] - reach - left) / du));
    const j0 = Math.max(0, Math.floor((c[v] - reach - bottom) / dv));
    const i1 = Math.min(cols, Math.ceil((c[u] + reach - left) / du));
    const j1 = Math.min(rows, Math.ceil((c[v] + reach - bottom) / dv));
    for (let j = j0; j < j1; j++) {
      const y = bottom + (j + .5) * dv;
      for (let i = i0; i < i1; i++) {
        const x = left + (i + .5) * du;
        const dx = x - c[u], dy = y - c[v], d2 = dx * dx + dy * dy;
        if (d2 > r2 * 1.3) continue;
        const limit = d2 <= r2*.7 && !c.depth ? 1 : edge(Math.atan2(dy,dx),c[u]+c[v]);
        if (d2 > r2 * limit) continue;
        const index = j*cols+i;
        let mask = empty;
        if (c.depth) {
          // 在实际命中面挖椭球形凹坑，中心深、边缘浅。踏步也可从上向下凿。
          const inv = 1 / c.depth**2 - 1 / r2;
          const lateral = d2/r2 + (c.axis === u ? dx*dx : c.axis === v ? dy*dy : 0)*inv;
          mask = 0;
          for (let k=0;k<layers;k++) {
            const dz = front+(k+.5)*dn-c[n];
            if (lateral + dz*dz*(c.axis === n ? 1/c.depth**2 : 1/r2) <= limit) mask |= 1 << k;
          }
          if (!mask) continue;
        }
        grid ??= new Uint32Array(cols * rows);
        if (removed && ordinal === cuts.length-1) {
          const fresh = mask & ~grid[index];
          for (let k=0;k<layers;k++) if (fresh & (1 << k)) {
            const z = layers===1 ? part[n] : front+(k+.5)*dn;
            removed(n === 'x' ? z : x, n === 'y' ? z : y, n === 'z' ? z : n === 'y' ? y : x,cell);
          }
        }
        grid[index] |= mask;
      }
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
      box[u] = left + (i + right) * .5 * du;
      box[v] = bottom + (j + top) * .5 * dv;
      box[size[u]] = (right - i) * du;
      box[size[v]] = (top - j) * dv;
      if (!mask) boxes.push(box);
      else for (let k=0;k<layers;) {
        if (mask & (1 << k)) { k++; continue; }
        const start = k++;
        while (k<layers && !(mask & (1 << k))) k++;
        boxes.push({...box,[n]:front+(start+k)*.5*dn,[size[n]]:(k-start)*dn});
      }
      i = right;
    }
  }
  return boxes;
}
