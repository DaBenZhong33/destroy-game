import type { ApartmentPart } from '../world/apartment.ts';

export type Cut = { x: number; y: number; z: number; radius: number };
const size = { x: 'width', y: 'height', z: 'depth' } as const;

// 以世界坐标扰动边缘，同一击跨分区、读档重算时保持一致。
function edge(angle: number, phase: number) {
  return 1 + .13 * Math.sin(3 * angle + phase) + .10 * Math.sin(7 * angle - phase)
    + .07 * Math.sin(16 * angle + phase);
}

export function carve(part: ApartmentPart, cuts: readonly Cut[], resolution = .1,
                      removed?: (x:number,y:number,z:number) => void): ApartmentPart[] {
  if (!cuts.length) return [part];
  if (!Number.isFinite(resolution) || resolution <= 0) throw new RangeError('切割精度必须为正数');
  // 薄板的体素只沿表面展开，厚度方向整列贯通。均分余量，避免边界生成极薄碰撞盒。
  const n = part.kind === 'step' ? 'z' : part.kind === 'floor' || part.height < Math.min(part.width, part.depth)
    ? 'y' : part.width < part.depth ? 'x' : 'z';
  const u = n === 'x' ? 'z' : 'x', v = n === 'y' ? 'z' : 'y';
  const width = part[size[u]], height = part[size[v]];
  const left = part[u] - width / 2, bottom = part[v] - height / 2;
  const cols = Math.max(1, Math.round(width / resolution)), rows = Math.max(1, Math.round(height / resolution));
  const du = width / cols, dv = height / rows;
  let grid: Uint8Array | undefined;
  for (const c of cuts) {
    const normal = Math.max(0, Math.abs(c[n] - part[n]) - part[size[n]] / 2);
    const r2 = c.radius ** 2 - normal ** 2;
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
        if (d2 > r2 * 1.3 || (d2 > r2 * .7 && d2 > r2 * edge(Math.atan2(dy, dx), c[u] + c[v]))) continue;
        grid ??= new Uint8Array(cols * rows);
        if (removed && c === cuts[cuts.length-1] && !grid[j*cols+i]) {
          removed(n === 'x' ? part.x : x, n === 'y' ? part.y : y, n === 'z' ? part.z : n === 'y' ? y : x);
        }
        grid[j * cols + i] = 1;
      }
    }
  }
  if (!grid) return [part];

  // 从每个未处理的实心格向右、再向上延伸；标记已合并区域，不为单格创建物理对象。
  const boxes: ApartmentPart[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols;) {
      if (grid[j * cols + i]) { i++; continue; }
      let right = i + 1, top = j + 1;
      while (right < cols && !grid[j * cols + right]) right++;
      extend: while (top < rows) {
        for (let k = i; k < right; k++) if (grid[top * cols + k]) break extend;
        grid.fill(1, top * cols + i, top * cols + right);
        top++;
      }
      const box = {...part};
      box[u] = left + (i + right) * .5 * du;
      box[v] = bottom + (j + top) * .5 * dv;
      box[size[u]] = (right - i) * du;
      box[size[v]] = (top - j) * dv;
      boxes.push(box);
      i = right;
    }
  }
  return boxes;
}
