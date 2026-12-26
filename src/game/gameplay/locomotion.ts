import type { City, Obstacle } from '../city/types.ts';
import type { ApartmentPart } from '../world/apartment.ts';
import type { Matrix4 } from 'three/webgpu';
import { inStreet, prepare, type Player } from './walk.ts';
import {assemblies, road, bedrock} from '../destruction/assemblies.ts';
import {playerRadius as radius, SurfaceIndex} from '../world/surfaces.ts';

const height = 1.8, maxStep = .21, epsilon = 1e-6;
const escapeDirections = Array.from({length: 12}, (_, i) => ({
  ux: Math.cos(i * Math.PI / 6), uz: Math.sin(i * Math.PI / 6),
}));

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
                           limit?:number, index=new SurfaceIndex(parts)) {
  const groups = assemblies(parts);
  const framed=parts.some(p=>p.role);
  const neighbors = city.buildings.filter(b => b.id !== '120' && !groups.has('front/'+b.id)).map(prepare);
  const obstacles = objects.filter(o => !groups.has('prop/'+o.id));
  const dug = parts.some(p=>road(p.id));
  const sidewalks = city.sidewalks.map(prepare);
  // 样本楼的行走边界由实墙和残骸决定，破口后允许沿现有地坪抵近内柱。
  const interiors = city.buildings.filter(b => b.id==='120'||groups.get('front/'+b.id)?.[0].role)
    .map(b=>({inside:prepare(b),margin:b.id==='120'?0:radius}));

  function refresh(remaining: readonly ApartmentPart[]) {
    index = new SurfaceIndex(remaining);
  }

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
    const local = index.at(x,z);
    if (local) for (const p of local) {
      if (missing.has(p.id)) continue;
      if (Math.abs(x - p.x) >= p.width / 2 + radius || Math.abs(z - p.z) >= p.depth / 2 + radius) continue;
      const top = p.y + p.height / 2;
      if (top <= feet + step + epsilon) floor = Math.max(floor, top);
      else ceiling = Math.min(ceiling, p.y - p.height / 2);
    }
    const fixedCeiling = ceiling;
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
    return { floor, ceiling, lift, fixedCeiling };
  }

  function allowed(x: number, z: number) {
    if (limit) return Math.max(Math.abs(x),Math.abs(z)) <= limit-radius;
    return (inStreet(x, z, city.layout) || interiors.some(({inside,margin})=>inside(x,z,margin))) &&
      !neighbors.some(hit => hit(x, z, .38)) &&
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
      if (framed) {
        // 能翻越时只找近侧出口；固定顶板挡住时，各方向搜到净空、固定墙或场地边界。
        // 每帧只执行第一步，落物移开即可中止。
        const stride=Math.min(.1,dt*6);
        const room=space.fixedCeiling-height-player.y;
        const rise=space.lift-player.y;
        const range=rise>room ? Infinity : Math.min(height,rise);
        const open=new Set(escapeDirections);
        for (let r=stride; r>0 && r<=range+epsilon && open.size; r+=stride) {
          for (const direction of open) {
            const {ux,uz}=direction;
            const x=player.x+r*ux, z=player.z+r*uz;
            const next=allowed(x,z) && clearance(x,z,player.y,0);
            if (!next || next.fixedCeiling<player.y+height-epsilon) {
              open.delete(direction);
              continue;
            }
            if (next.ceiling<player.y+height-epsilon) continue;
            player.x+=stride*ux;
            player.z+=stride*uz;
            player.grounded=safe(player);
            player.vy=0;
            return;
          }
        }
        player.y+=Math.max(0,Math.min(stride,rise,room));
        player.vy=0;
        player.grounded=safe(player);
        return;
      }
      escape: for (let r = .15; r<=1.81; r+=.15) {
        for (const {ux, uz} of escapeDirections) {
          if (move(player.x + r * ux, player.z + r * uz)) {
            break escape;
          }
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
