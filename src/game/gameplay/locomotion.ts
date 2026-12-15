import type { City, Obstacle } from '../city/types.ts';
import type { ApartmentPart } from '../world/apartment.ts';
import { inStreet, prepare, type Player } from './walk.ts';

const radius = .30, height = 1.8, maxStep = .21, epsilon = 1e-6;

export function locomotion(city: City, objects: Obstacle[], parts: readonly ApartmentPart[], missing: ReadonlySet<string> = new Set()) {
  const neighbors = city.buildings.filter(b => b.id !== '120').map(prepare);
  const sidewalks = city.sidewalks.map(prepare);
  const apartment = city.buildings.find(b => b.id === '120');
  const interior = apartment && prepare(apartment);

  // 静态分件按角色半宽扩张后放入 2 米格，脚下和头顶共用一次查询。
  const cells = new Map<number, ApartmentPart[]>();
  const key = (i: number, j: number) => i * 256 + j;
  for (const part of parts) {
    const w = part.width / 2 + radius, d = part.depth / 2 + radius;
    for (let i = Math.floor((part.x - w) / 2); i <= Math.floor((part.x + w) / 2); i++) {
      for (let j = Math.floor((part.z - d) / 2); j <= Math.floor((part.z + d) / 2); j++) {
        const id = key(i, j);
        if (!cells.has(id)) cells.set(id, []);
        cells.get(id)!.push(part);
      }
    }
  }

  function clearance(x: number, z: number, feet: number, step: number) {
    let floor = sidewalks.some(hit => hit(x, z, radius)) ? .15 : 0;
    let ceiling = Infinity;
    const local = cells.get(key(Math.floor(x / 2), Math.floor(z / 2)));
    if (local) for (const p of local) {
      if (missing.has(p.id)) continue;
      if (Math.abs(x - p.x) >= p.width / 2 + radius || Math.abs(z - p.z) >= p.depth / 2 + radius) continue;
      const top = p.y + p.height / 2;
      if (top <= feet + step + epsilon) floor = Math.max(floor, top);
      else ceiling = Math.min(ceiling, p.y - p.height / 2);
    }
    return { floor, ceiling };
  }

  function safe({x, y, z}: Pick<Player, 'x' | 'y' | 'z'>) {
    if ((!inStreet(x, z) && !interior?.(x, z, 0)) || neighbors.some(hit => hit(x, z, .38))) return false;
    if (objects.some(o => Math.abs(o.x - x) < o.halfX + .27 && Math.abs(o.z - z) < o.halfZ + .27)) return false;
    const space = clearance(x, z, y, 0);
    return Math.abs(space.floor - y) < .01 && space.ceiling >= y + height - epsilon;
  }
  function movePlayer(player: Player, right: number, forward: number, distance: number, jump: boolean, dt: number) {
    if (jump && player.grounded) {
      player.vy = 5.05;
      player.grounded = false;
    }
    const step = player.grounded ? maxStep : 0;
    const stride = distance / Math.max(1, Math.hypot(right, forward));
    const cos = Math.cos(player.yaw), sin = Math.sin(player.yaw);
    const dx = (right * cos - forward * sin) * stride;
    const dz = (-right * sin - forward * cos) * stride;
    let space = clearance(player.x, player.z, player.y, step);

    function move(x: number, z: number) {
      if (!inStreet(x, z) && !interior?.(x, z, 0)) return;
      if (neighbors.some(hit => hit(x, z, .38))) return;
      if (objects.some(o => Math.abs(o.x - x) < o.halfX + .27 && Math.abs(o.z - z) < o.halfZ + .27)) return;
      const next = clearance(x, z, player.y, step);
      if (next.floor > player.y + step + epsilon || Math.max(player.y, next.floor) + height > next.ceiling + epsilon) return;
      player.x = x;
      player.z = z;
      space = next;
    }

    if (dx) move(player.x + dx, player.z);
    if (dz) move(player.x, player.z + dz);
    // 下楼连续贴合踏步；超过单级高度的落差才进入自由落体。
    if (player.grounded && player.y - space.floor <= maxStep + epsilon) {
      player.y = space.floor;
      player.vy = 0;
      return;
    }
    player.vy -= 15 * dt;
    player.y += player.vy * dt;
    if (player.y + height > space.ceiling) {
      player.y = space.ceiling - height;
      player.vy = Math.min(0, player.vy);
    }
    player.grounded = player.y <= space.floor + epsilon;
    if (player.grounded) {
      player.y = space.floor;
      player.vy = 0;
    }
  }
  return Object.assign(movePlayer, {safe});
}
