import {span} from '../engine/occupancy.ts';
import {pitch} from '../engine/pitch.ts';
import type { Part } from '../engine/types.ts';
import { clusters } from './assemblies.ts';
import { carve, thicknessAxis, type Cut } from './fracture.ts';

const epsilon = 1e-7;

// 以原件坐标分盒，切面两边分别重查连通性。立面附件允许搭接，体素则要求共面。
export function cutGroups(boxes: Part[], axis: 'x'|'y'|'z', plane: number) {
  const size = axis==='x' ? 'width' : axis==='y' ? 'height' : 'depth';
  const pieces: Part[][] = [[],[]];
  for (const b of boxes) {
    const start=b[axis]-b[size]/2, end=start+b[size];
    // 正端可能只有不足一格的轮廓，先按实际边界判侧，再吸附内部断面。
    if (plane<=start+epsilon || plane>=end-epsilon) {
      pieces[b[axis]<plane ? 0 : 1].push(b);
      continue;
    }
    const grid=span(b,axis);
    const boundary=grid.surface(Math.max(0,Math.min(grid.count,Math.round((plane-start)/pitch))));
    if (boundary<=start+epsilon || boundary>=end-epsilon) pieces[b[axis]<plane ? 0 : 1].push(b);
    else {
      pieces[0].push({...b,[axis]:(start+boundary)/2,[size]:boundary-start});
      pieces[1].push({...b,[axis]:(boundary+end)/2,[size]:end-boundary});
    }
  }
  return pieces.flatMap(boxes[0]?.role ? clusters : group=>connected(group));
}

// 读档校验和实际恢复必须对同一条失托切口排除相同的脱落件。
export function replayFixed(part:Part,cuts:readonly Cut[],initial?:readonly Part[]) {
  const boxes=carve(part,cuts,pitch,undefined,initial);
  return cuts.some(c=>c.released) ? separate(part,boxes).fixed : boxes;
}

// 板面四周是连接到原结构的边界。前后两层表皮本身不算支撑。
export function separate(panel: Part, boxes: Part[]) {
  const n = thicknessAxis(panel);
  const fixed: Part[] = [], loose: Part[][] = [];
  // 雨棚的斜布、垂布和包边有搭接，只有靠墙的一排是固定点。
  for (const group of panel.profile ? clusters(boxes) : connected(boxes)) {
    const supported = panel.profile ? group.some(b=>b.anchor) : group.some(b =>
      (n !== 'x' && 2*Math.abs(b.x-panel.x)+b.width >= panel.width-epsilon) ||
      (n !== 'y' && 2*Math.abs(b.y-panel.y)+b.height >= panel.height-epsilon) ||
      (n !== 'z' && 2*Math.abs(b.z-panel.z)+b.depth >= panel.depth-epsilon));
    if (supported) fixed.push(...group);
    else loose.push(group);
  }
  return {fixed,loose};
}

// 同一局部坐标系中的实心盒不重叠。沿每个轴只配对共面的正、负面，
// 再检查另两轴有实际重叠，排除仅接触棱或顶点的情况。
export function connected(boxes: Part[], blocked?:(a:Part,b:Part)=>boolean): Part[][] {
  if (boxes.length < 2) return boxes.length ? [boxes] : [];
  const parent = boxes.map((_, i) => i);
  function root(i: number) {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  }

  const low = boxes.map(b => [b.x - b.width / 2, b.y - b.height / 2, b.z - b.depth / 2]);
  const high = boxes.map(b => [b.x + b.width / 2, b.y + b.height / 2, b.z + b.depth / 2]);
  const starts = parent.slice(), ends = parent.slice();
  function overlap(i: number, j: number, axis: number) {
    return Math.min(high[i][axis], high[j][axis]) - Math.max(low[i][axis], low[j][axis]) > epsilon;
  }
  let count = boxes.length;
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    starts.sort((i, j) => low[i][axis] - low[j][axis]);
    ends.sort((i, j) => high[i][axis] - high[j][axis]);
    let first = 0;
    for (const i of ends) {
      const plane = high[i][axis];
      while (first < starts.length && low[starts[first]][axis] < plane - epsilon) first++;
      for (let k = first; k < starts.length; k++) {
        const j = starts[k];
        if (low[j][axis] > plane + epsilon) break;
        if (!overlap(i, j, u) || !overlap(i, j, v)) continue;
        if (blocked?.(boxes[i],boxes[j])) continue;
        const a = root(i), b = root(j);
        if (a === b) continue;
        parent[b] = a;
        if (--count === 1) return [boxes];
      }
    }
  }
  const groups = new Map<number, Part[]>();
  boxes.forEach((box, i) => {
    const key = root(i);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(box);
  });
  return [...groups.values()];
}
