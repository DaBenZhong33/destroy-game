import type { ApartmentPart as Part } from '../world/apartment.ts';
import type { Point } from './damage.ts';
import {road} from './assemblies.ts';

const columns = [-22.65, -19.18, -15.75, -11.6, -7.65];
const rows = [7.7, 11.55, 15.7, 19.7];
const index = (edges: number[], v: number) => edges.slice(1, -1).filter(n => v >= n).length;
export const cell = (p: Point) => index(columns, p.x) + 4 * index(rows, p.z) + (p.y >= 3.95 ? 12 : 0);
export const structural = (p: Part) => p.kind === 'wall' || p.kind === 'floor' || p.kind === 'step';
export const baseId = (id: string) => id.split('@')[0];
export const foundation = (p: Pick<Part,'id'>) => baseId(p.id) === '120/slab/ground' || p.id.startsWith('shell/threshold');
export const groundPart = (p: Pick<Part,'id'>) => road(p.id) || foundation(p) || /^front\/b\d+-v1\/ground\//.test(p.id);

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
  // failed 仅记发生过失托的区域，不驱动后续掉落。stress 保留给旧版存档。
  readonly retained = new Map<string,Part[]>();
  readonly failed = new Set<number>();
  readonly stress = Array<number>(24).fill(0);
  readonly sections: Sections;
  constructor(sections: Sections) { this.sections = sections; }
  reset() {
    this.retained.clear();
    this.failed.clear();
    this.stress.fill(0);
  }
}
