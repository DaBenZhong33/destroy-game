import type { Part } from '../engine/types.ts';
import { clusters } from './assemblies.ts';
import { thicknessAxis } from './fracture.ts';

const epsilon = 1e-7;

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
export function connected(boxes: Part[]): Part[][] {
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
