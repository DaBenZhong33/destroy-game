import type { ApartmentPart } from '../world/apartment.ts';
import type { Point } from './damage.ts';

type Axis = keyof Point;
export type Cut = Point & { radius: number; depth?: number; axis?: Axis; released?: true };
const size = { x: 'width', y: 'height', z: 'depth' } as const;

export function thicknessAxis(part: ApartmentPart): Axis {
  if (part.kind === 'step') return 'z';
  if (part.kind === 'floor' || part.height < Math.min(part.width, part.depth)) return 'y';
  return part.width < part.depth ? 'x' : 'z';
}

export function chiselCut(part: ApartmentPart, {x,y,z}: Point, dir: Point): Cut {
  const axis = part.kind === 'step' && Math.abs(dir.y) > Math.abs(dir.z) ? 'y' : thicknessAxis(part);
  const concrete = part.material === 'concrete';
  return {x,y,z,axis, radius: concrete ? .235 : .295, depth: concrete ? .064 : .092};
}

// 以世界坐标扰动边缘，同一击跨分区、读档重算时保持一致。
function edge(angle: number, phase: number) {
  return 1 + .13 * Math.sin(3 * angle + phase) + .10 * Math.sin(7 * angle - phase)
    + .07 * Math.sin(16 * angle + phase);
}

type Emit = (x:number,y:number,z:number,cell: Pick<ApartmentPart,'width'|'height'|'depth'>) => void;
export function carve(part: ApartmentPart, cuts: readonly Cut[], resolution = .1,
                      removed?: Emit, initial?: readonly ApartmentPart[]): ApartmentPart[] {
  if (!cuts.length) return initial ? [...initial] : [part];
  if (!Number.isFinite(resolution) || resolution <= 0) throw new RangeError('切割精度必须为正数');
  const n = thicknessAxis(part);
  // 动态残骸的旧断边可能不在网格线上。只在各实心盒内部切割，不回填原缺口。
  if (initial) return initial.flatMap(b => carveBox(b,n,cuts,resolution,removed));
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
  const layers = cuts.some(c=>c.depth) ? Math.min(30,Math.max(1,Math.round(thickness/.05))) : 1;
  const dn = thickness / layers, empty = (1 << layers) - 1;
  const cell = {width:n==='x'?dn:du,height:n==='y'?dn:dv,depth:n==='z'?dn:n==='y'?dv:du};
  let grid: Uint32Array | undefined;
  for (const [ordinal,c] of cuts.entries()) {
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
