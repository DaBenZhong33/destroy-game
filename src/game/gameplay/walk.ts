import type { Footprint } from '../city/types.ts';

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
export const inStreet = (x: number, z: number) =>
  Math.max(Math.abs(x), Math.abs(z)) <= streetLimit && Math.min(Math.abs(x), Math.abs(z)) <= streetHalfWidth;
