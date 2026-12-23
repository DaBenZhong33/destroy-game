import { sampleScene, type Footprint, type StreetScene } from '../city/types.ts';

export function spawn() {
  return { x: 3.55, y: 0, z: -1.35, yaw: 2.185, pitch: .127, vy: 0, grounded: true };
}

export type Player = ReturnType<typeof spawn>;

export function prepare({rings}: Footprint) {
  const xs = rings[0].map(p => p[0]), zs = rings[0].map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  return (x: number, z: number, r: number) => {
    if (x < x0 - r || x > x1 + r || z < z0 - r || z > z1 + r) return false;
    let inside = false;
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const [a, b] = ring[i - 1], [c, d] = ring[i];
        const dx = c - a, dz = d - b;
        if ((b > z) !== (d > z) && x < a + dx * (z - b) / dz) inside = !inside;
        if (r > 0) {
          const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
          if ((x - a - t * dx) ** 2 + (z - b - t * dz) ** 2 < r * r) return true;
        }
      }
    }
    return inside;
  };
}

export const streetLimit = 42, streetHalfWidth = 8.6;
// 两个内凹和玻璃塔的退界单独放行，避免把整条路拓进其他楼的内部。
const setbacks = [
  {side: -1, from: 31.1, to: 46.3, reach: 12.2},
  {side: 1, from: 14.5, to: 16.7, reach: 10.7},
  {side: 1, from: 25.5, to: 27.7, reach: 11.2},
];
const original = {limit: streetLimit, roadHalf: 9, setbacks: [] as typeof setbacks};
const sample = {limit: 56, roadHalf: 12.6, setbacks};
export const streetArea = (layout?: StreetScene) => layout === sampleScene ? sample : original;
export function inStreet(x: number, z: number, layout?: StreetScene) {
  const area = streetArea(layout);
  return Math.max(Math.abs(x), Math.abs(z)) <= area.limit &&
    (Math.min(Math.abs(x), Math.abs(z)) <= streetHalfWidth ||
      area.setbacks.some(b => z >= b.from && z <= b.to && Math.sign(x) === b.side && Math.abs(x) <= b.reach));
}
