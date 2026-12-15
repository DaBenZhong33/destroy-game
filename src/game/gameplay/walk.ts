import type { City, Footprint, Obstacle } from '../city/types.ts';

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

export function walkSpace(city: City, objects: Obstacle[]) {
  const walls = city.buildings.map(prepare);
  const sidewalks = city.sidewalks.map(prepare);
  function clear(x: number, z: number) {
    return inStreet(x, z) && !walls.some(hit => hit(x, z, .38)) &&
      !objects.some(o => Math.abs(o.x - x) < o.halfX + .27 && Math.abs(o.z - z) < o.halfZ + .27);
  }
  return (player: Player, right: number, forward: number, distance: number) => {
    if (!right && !forward) return;
    const cos = Math.cos(player.yaw), sin = Math.sin(player.yaw);
    const stride = distance / Math.max(1, Math.hypot(right, forward));
    const dx = (right * cos - forward * sin) * stride;
    const dz = (-right * sin - forward * cos) * stride;
    if (clear(player.x + dx, player.z)) player.x += dx;
    if (clear(player.x, player.z + dz)) player.z += dz;
    player.y = sidewalks.some(hit => hit(player.x, player.z, 0)) ? .15 : 0;
  };
}
