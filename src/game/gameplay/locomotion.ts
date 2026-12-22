import type { City, Obstacle } from '../city/types.ts';
import type { ApartmentPart } from '../world/apartment.ts';
import type { Matrix4 } from 'three/webgpu';
import { inStreet, prepare, type Player } from './walk.ts';
import {assemblies, road, bedrock} from '../destruction/assemblies.ts';

const radius = .30, height = 1.8, maxStep = .21, epsilon = 1e-6;

type Piece = {boxes: readonly ApartmentPart[]; matrix: Matrix4};
type Rotated = {x: number; y: number; z: number; w: number; h: number; d: number; box: ApartmentPart; m: Matrix4['elements']};

// 残块是旋转盒，玩家脚印是水平正方形。沿两者的面法向和边叉积做分离轴测试，
// 同时裁剪脚印所在竖柱的相交高度，得到斜面在此处的实际支撑和头顶净空。
function column(p: Rotated, dx: number, dz: number, span: {low: number; high: number}) {
  const {m, box} = p;
  let low = -p.h, high = p.h;
  function clip(nx: number, ny: number, nz: number, half: number) {
    const dist = dx * nx + dz * nz;
    const extent = half + radius * (Math.abs(nx) + Math.abs(nz));
    if (Math.abs(ny) < 1e-9) return extent < 1e-9 || Math.abs(dist) < extent;
    const a = (-extent - dist) / ny, b = (extent - dist) / ny;
    low = Math.max(low, Math.min(a, b));
    high = Math.min(high, Math.max(a, b));
    return low < high;
  }
  const a = box.width / 2, b = box.height / 2, c = box.depth / 2;
  if (!clip(m[0], m[1], m[2], a) || !clip(m[4], m[5], m[6], b) || !clip(m[8], m[9], m[10], c)) return false;
  function edges(i: number, j: number, k: number, hj: number, hk: number) {
    return clip(0, m[i + 2], -m[i + 1], hj * Math.abs(m[k]) + hk * Math.abs(m[j])) &&
      clip(m[i + 1], -m[i], 0, hj * Math.abs(m[k + 2]) + hk * Math.abs(m[j + 2]));
  }
  if (!edges(0, 4, 8, b, c) || !edges(4, 8, 0, c, a) || !edges(8, 0, 4, a, b)) return false;
  span.low = p.y + low;
  span.high = p.y + high;
  return true;
}

export function locomotion(city: City, objects: Obstacle[], parts: readonly ApartmentPart[], missing: ReadonlySet<string> = new Set(),
                           limit?:number) {
  const groups = assemblies(parts);
  const neighbors = city.buildings.filter(b => b.id !== '120' && !groups.has('front/'+b.id)).map(prepare);
  const obstacles = objects.filter(o => !groups.has('prop/'+o.id));
  const dug = parts.some(p=>road(p.id));
  const sidewalks = city.sidewalks.map(prepare);
  const apartment = city.buildings.find(b => b.id === '120');
  const interior = apartment && prepare(apartment);

  // 静态分件按角色半宽扩张后放入 2 米格，脚下和头顶共用一次查询。
  const cells = new Map<number, ApartmentPart[]>();
  const key = (i: number, j: number) => i * 256 + j;
  function refresh(remaining: readonly ApartmentPart[]) {
    cells.clear();
    for (const part of remaining) {
      const w = part.width / 2 + radius, d = part.depth / 2 + radius;
      for (let i = Math.floor((part.x - w) / 2); i <= Math.floor((part.x + w) / 2); i++) {
        for (let j = Math.floor((part.z - d) / 2); j <= Math.floor((part.z + d) / 2); j++) {
          const id = key(i, j);
          if (!cells.has(id)) cells.set(id, []);
          cells.get(id)!.push(part);
        }
      }
    }
  }
  refresh(parts);

  const fragments: Rotated[] = [], span = {low: 0, high: 0};
  function rubble(pieces: Iterable<Piece>) {
    let used = 0;
    for (const {boxes, matrix} of pieces) {
      const m = matrix.elements;
      for (const box of boxes) {
        const p = fragments[used++] ??= {x: 0, y: 0, z: 0, w: 0, h: 0, d: 0, box, m};
        const a = box.width / 2, b = box.height / 2, c = box.depth / 2;
        p.box = box;
        p.m = m;
        p.x = m[0] * box.x + m[4] * box.y + m[8] * box.z + m[12];
        p.y = m[1] * box.x + m[5] * box.y + m[9] * box.z + m[13];
        p.z = m[2] * box.x + m[6] * box.y + m[10] * box.z + m[14];
        p.w = Math.abs(m[0]) * a + Math.abs(m[4]) * b + Math.abs(m[8]) * c + radius;
        p.h = Math.abs(m[1]) * a + Math.abs(m[5]) * b + Math.abs(m[9]) * c;
        p.d = Math.abs(m[2]) * a + Math.abs(m[6]) * b + Math.abs(m[10]) * c + radius;
      }
    }
    fragments.length = used;
  }

  function clearance(x: number, z: number, feet: number, step: number) {
    let floor = dug ? bedrock : sidewalks.some(hit => hit(x, z, radius)) ? .15 : 0;
    let ceiling = Infinity;
    const local = cells.get(key(Math.floor(x / 2), Math.floor(z / 2)));
    if (local) for (const p of local) {
      if (missing.has(p.id)) continue;
      if (Math.abs(x - p.x) >= p.width / 2 + radius || Math.abs(z - p.z) >= p.depth / 2 + radius) continue;
      const top = p.y + p.height / 2;
      if (top <= feet + step + epsilon) floor = Math.max(floor, top);
      else ceiling = Math.min(ceiling, p.y - p.height / 2);
    }
    let lift = feet;
    for (const p of fragments) {
      const dx = x - p.x, dz = z - p.z;
      if (Math.abs(dx) >= p.w || Math.abs(dz) >= p.d || !column(p, dx, dz, span)) continue;
      if (span.high <= feet + step + epsilon) floor = Math.max(floor, span.high);
      else {
        ceiling = Math.min(ceiling, span.low);
        if (span.low < feet + height - epsilon) lift = Math.max(lift, span.high);
      }
    }
    return { floor, ceiling, lift };
  }

  function allowed(x: number, z: number) {
    if (limit) return Math.max(Math.abs(x),Math.abs(z)) <= limit-radius;
    return (inStreet(x, z) || interior?.(x, z, 0)) && !neighbors.some(hit => hit(x, z, .38)) &&
      !obstacles.some(o => Math.abs(o.x - x) < o.halfX + .27 && Math.abs(o.z - z) < o.halfZ + .27);
  }
  function safe({x, y, z}: Pick<Player, 'x' | 'y' | 'z'>) {
    if (!allowed(x, z)) return false;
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
      if (!allowed(x, z)) return false;
      const next = clearance(x, z, player.y, step);
      if (Math.max(player.y, next.floor) + height > next.ceiling + epsilon) return false;
      player.x = x;
      player.z = z;
      space = next;
      return true;
    }

    // 仅在移动残块已穿入玩家且下方没有退路时脱困，优先侧移，整片压下时站到落板上。
    if (space.lift > player.y && space.ceiling < space.floor + height - epsilon) {
      escape: for (let r = .15; r <= 1.81; r += .15) {
        for (let i = 0; i < 12; i++) {
          const angle = i * Math.PI / 6;
          if (move(player.x + r * Math.cos(angle), player.z + r * Math.sin(angle))) break escape;
        }
      }
      let feet = player.y, above = space;
      while (above.lift > feet) {
        feet = above.lift;
        above = clearance(player.x, player.z, feet, step);
        if (above.ceiling >= above.floor + height - epsilon) {
          space = above;
          player.y = above.floor;
          player.vy = 0;
          break;
        }
      }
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
  return Object.assign(movePlayer, {safe, refresh, rubble});
}
