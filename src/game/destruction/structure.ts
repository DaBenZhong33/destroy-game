import type { ApartmentPart as Part } from '../world/apartment.ts';
import type { Point } from './damage.ts';

const columns = [-22.65, -19.18, -15.75, -11.6, -7.65];
const rows = [7.7, 11.55, 15.7, 19.7];
const index = (edges: number[], v: number) => edges.slice(1, -1).filter(n => v >= n).length;
export const cell = (p: Point) => index(columns, p.x) + 4 * index(rows, p.z) + (p.y >= 3.95 ? 12 : 0);
export const structural = (p: Part) => p.kind === 'wall' || p.kind === 'floor' || p.kind === 'step';
export const baseId = (id: string) => id.split('@')[0];
export const foundation = (p: Part) => baseId(p.id) === '120/slab/ground' || p.id.startsWith('shell/threshold');

export function partition(parts: Part[]): Part[] {
  // 只沿跨度分区，保持薄板厚度、门洞和台阶原样。纹理始终按分区前坐标采样。
  const axes = [['x', 'width', columns], ['y', 'height', [3.95]], ['z', 'depth', rows]] as const;
  return parts.flatMap(p => {
    if (!structural(p) || p.kind === 'step') return [p];
    let tiles = [p];
    for (const [axis, size, planes] of axes) for (const plane of planes) {
      tiles = tiles.flatMap(t => {
        const a = t[axis] - t[size] / 2, b = a + t[size];
        if (plane < a + .21 || plane > b - .21) return [t];
        return [{...t, [size]: plane - a, [axis]: (plane + a) / 2},
          {...t, [size]: b - plane, [axis]: (plane + b) / 2}];
      });
    }
    return tiles.map(t => ({...t, id: p.id + '@' + cell(t)}));
  });
}

export function connections(parts: readonly Part[]) {
  return Array.from({length: 24}, (_, i) => {
    const x = i % 4, z = Math.floor(i / 4) % 3;
    const links = [i < 12 ? i + 12 : i - 12];
    if (x > 0) links.push(i - 1);
    if (x < 3) links.push(i + 1);
    if (z > 0) links.push(i - 4);
    if (z < 2) links.push(i + 4);
    const members = parts.filter(p => cell(p) === i && !foundation(p));
    return { i, links, members, x: (columns[x] + columns[x+1]) / 2, z: (rows[z] + rows[z+1]) / 2 };
  });
}
export type Sections = ReturnType<typeof connections>;
export class Supports {
  readonly failed = new Set<number>();
  readonly stress = Array<number>(24).fill(0);
  readonly sections: Sections;
  constructor(sections: Sections) { this.sections = sections; }
  reset() {
    this.failed.clear();
    this.stress.fill(0);
  }
  // 按实际贯穿面积削弱当地支承，接缝上的同一次破坏也会分摊到相邻连接。
  weaken(i: number, loss: number) {
    if (loss <= 0 || this.failed.has(i)) return;
    this.stress[i] = Math.min(2, this.stress[i] + loss);
    for (const j of this.sections[i].links) {
      if (!this.failed.has(j)) this.stress[j] = Math.min(2, this.stress[j] + loss * .24);
    }
  }
  advance(dt: number) {
    const released = [];
    for (const s of this.sections) {
      if (this.failed.has(s.i)) continue;
      let load = 0, dx = 0, dz = 0;
      for (const j of s.links) if (this.failed.has(j)) {
        const neighbor = this.sections[j];
        const weight = j === s.i - 12 ? 3.6 : j === s.i + 12 ? 1.3 : .95;
        load += weight;
        dx += (neighbor.x - s.x) * weight;
        dz += (neighbor.z - s.z) * weight;
      }
      // 下层失托比相邻跨失去侧向约束快；接头按过载量逐步撕开。
      this.stress[s.i] += dt * load * (1 + .24 * Math.sin(s.x * 7 + s.z));
      if (this.stress[s.i] >= 1) released.push({ ...s, dx, dz });
    }
    for (const s of released) this.failed.add(s.i);
    return released;
  }
}
