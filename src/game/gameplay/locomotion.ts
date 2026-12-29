import type { City, Obstacle } from '../city/types.ts';
import type { ApartmentPart } from '../world/apartment.ts';
import type { Matrix4 } from 'three/webgpu';
import { inStreet, prepare, type Player } from './walk.ts';
import { playerMotion } from './playerMotion.ts';
import {assemblies, road, bedrock} from '../destruction/assemblies.ts';
import {playerRadius as radius, SurfaceIndex} from '../world/surfaces.ts';

const height = 1.8, maxStep = .21, maxEscapeStep = .1, epsilon = 1e-6;
function directions(count: number, offset = 0) {
  return Array.from({length: count}, (_, i) => {
    const angle = (i + offset) * 2 * Math.PI / count;
    return {ux: Math.cos(angle), uz: Math.sin(angle)};
  });
}
const escapeDirections = directions(12);

type Piece = {boxes: readonly ApartmentPart[]; matrix: Matrix4; body?: {isFixed(): boolean; isSleeping(): boolean}};
type Rotated = {x: number; y: number; z: number; w: number; h: number; d: number; box: ApartmentPart; m: Matrix4['elements']; body?: Piece['body']};
type Landing = Pick<Player, 'x' | 'y' | 'z'>;

// 残块是旋转盒，玩家脚印是水平正方形。沿两者的面法向和边叉积做分离轴测试，
// 同时裁剪脚印所在竖柱的相交高度，得到斜面在此处的实际支撑和头顶净空。
function column(p: Rotated, dx: number, dz: number, span: {low: number; high: number}, footprint = radius) {
  const {m, box} = p;
  let low = -p.h, high = p.h;
  function clip(nx: number, ny: number, nz: number, half: number) {
    const dist = dx * nx + dz * nz;
    const extent = half + footprint * (Math.abs(nx) + Math.abs(nz));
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
    for (const {boxes, matrix, body} of pieces) {
      const m = matrix.elements;
      for (const box of boxes) {
        const p = fragments[used++] ??= {x: 0, y: 0, z: 0, w: 0, h: 0, d: 0, box, m};
        const a = box.width / 2, b = box.height / 2, c = box.depth / 2;
        p.box = box;
        p.body = body;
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

  function clearance(x: number, z: number, feet: number, step: number, blockers?: Rotated[]) {
    let floor = dug ? bedrock : sidewalks.some(hit => hit(x, z, radius)) ? .15 : 0;
    let ceiling = Infinity;
    const local = index.at(x,z);
    if (local) for (const p of local) {
      if (missing.has(p.id)) continue;
      if (p.role==='door') continue;
      if (Math.abs(x - p.x) >= p.width / 2 + radius || Math.abs(z - p.z) >= p.depth / 2 + radius) continue;
      const top = p.y + p.height / 2;
      if (top <= feet + step + epsilon) floor = Math.max(floor, top);
      else ceiling = Math.min(ceiling, p.y - p.height / 2);
    }
    const fixedCeiling = ceiling;
    let blocker: Rotated | undefined;
    let lift = feet;
    for (const p of blockers ?? fragments) {
      // 侧向探路只需要知道是否挡身；实际移动和存档仍取完整断面。
      if (blockers && ceiling < feet + height - epsilon) break;
      const dx = x - p.x, dz = z - p.z;
      if (Math.abs(dx) >= p.w || Math.abs(dz) >= p.d || !column(p, dx, dz, span)) continue;
      // 脚下新增的薄残骸也会侵入身体；抬脚后净空不够时须从原脚面脱困。
      if (span.high > feet + epsilon && span.low < feet + height - epsilon) lift = Math.max(lift, span.high);
      if (span.high <= feet + step + epsilon) floor = Math.max(floor, span.high);
      else if (span.low < ceiling) {
        ceiling = span.low;
        blocker = p;
      }
    }
    return { floor, ceiling, lift, fixedCeiling, blocker };
  }

  function allowed(x: number, z: number) {
    if (limit) return Math.max(Math.abs(x),Math.abs(z)) <= limit-radius;
    return (inStreet(x, z, city.layout) || interiors.some(({inside,margin})=>inside(x,z,margin))) &&
      !neighbors.some(hit => hit(x, z, .38)) &&
      !obstacles.some(o => Math.abs(o.x - x) < o.halfX + .27 && Math.abs(o.z - z) < o.halfZ + .27);
  }
  function safe({x, y, z}: Landing) {
    if (!allowed(x, z)) return false;
    const space = clearance(x, z, y, 0);
    return Math.abs(space.floor - y) < .01 && space.ceiling >= y + height - epsilon;
  }
  // 普通行走允许脚尖搭边。主动翻越则要求落点中心和四角均有停稳的支承。
  function supported(x: number, y: number, z: number) {
    const local = index.at(x, z);
    if (local) for (const p of local) {
      if (!missing.has(p.id) && Math.abs(x - p.x) <= p.width / 2 && Math.abs(z - p.z) <= p.depth / 2 &&
          Math.abs(p.y + p.height / 2 - y) < .01) return true;
    }
    for (const p of fragments) {
      const dx = x - p.x, dz = z - p.z;
      if (Math.abs(dx) >= p.w || Math.abs(dz) >= p.d || !p.body) continue;
      if (column(p, dx, dz, span, 0) && Math.abs(span.high - y) < .01 &&
          (p.body.isFixed() || p.body.isSleeping())) return true;
    }
    return false;
  }
  function footing({x, y, z}: Landing) {
    const edge = radius * .8;
    return supported(x, y, z) && supported(x - edge, y, z - edge) && supported(x + edge, y, z - edge) &&
      supported(x - edge, y, z + edge) && supported(x + edge, y, z + edge);
  }
  function ledge(p: Player, ux: number, uz: number) {
    if (!safe(p)) return;
    // 只抓近处第一处高于普通跳跃的棱边，不自动跨过窄栏或隔空吸向远处平台。
    let top: number | undefined;
    for (let i = 1; i <= 24; i++) {
      const x = p.x + ux * i * .05, z = p.z + uz * i * .05;
      const {floor, ceiling} = clearance(x, z, p.y, 1.2);
      if (ceiling < floor + height - epsilon) return;
      if (top === undefined) {
        if (i > 8) return;
        if (floor <= p.y + maxStep + epsilon) continue;
        if (floor < p.y + .81 - epsilon) return;
        top = floor;
      }
      if (Math.abs(top - floor) > .01) return;
      const target = {x, y: floor, z};
      if (footing(target)) return target;
    }
  }
  function canClimb(p: Player, target: Landing) {
    if (!footing(target) || clearance(p.x, p.z, p.y, 0).ceiling < target.y + height - epsilon) return false;
    const dx = target.x - p.x, dz = target.z - p.z;
    const count = Math.ceil(Math.hypot(dx, dz) / .05);
    for (let i = 1; i <= count; i++) {
      const x = p.x + dx * i / count, z = p.z + dz * i / count;
      if (!allowed(x, z) || clearance(x, z, target.y, 0).ceiling < target.y + height - epsilon) return false;
    }
    return true;
  }
  function sideExit(player: Player, dx: number, dz: number, stride: number, range: number) {
    if (stride <= 0) return;
    const head = player.y + height - epsilon;
    const blockers = fragments.filter(p => p.y + p.h > player.y + epsilon && p.y - p.h < head);
    // 密集探测只在本步内复用经过的米格。旋转盒的水平包围范围已含脚印半径。
    const cells = new Map<string, Rotated[]>();
    function nearby(x: number, z: number) {
      if (blockers.length < 32) return blockers;
      const i = Math.floor(x), j = Math.floor(z), key = i + ',' + j;
      let local = cells.get(key);
      if (!local) {
        local = blockers.filter(p => Math.abs(p.x - i - .5) <= p.w + .5 && Math.abs(p.z - j - .5) <= p.d + .5);
        cells.set(key, local);
      }
      return local;
    }
    let reach = 0;
    function search(dirs: typeof escapeDirections) {
      const open = new Set(dirs);
      for (let r = stride; open.size && r <= range + epsilon; r += stride) {
        reach = Math.max(reach, r);
        for (const dir of open) {
          const x = player.x + r * dir.ux, z = player.z + r * dir.uz;
          const next = allowed(x, z) && clearance(x, z, player.y, 0, nearby(x, z));
          if (!next || next.fixedCeiling < head) open.delete(dir);
          else if (next.ceiling >= head) return dir;
        }
      }
    }

    const length = Math.hypot(dx, dz);
    if (length > epsilon) {
      const preferred = search([{ux: dx / length, uz: dz / length}]);
      if (preferred) return preferred;
    }
    const nearest = search(escapeDirections);
    if (nearest || range !== Infinity) return nearest;

    // 顶板封住上方才补查中线。最远处半个扇区的弧长不超过一步时停止。
    for (let count = escapeDirections.length; Math.PI * reach / count > maxEscapeStep; count *= 2) {
      const exit = search(directions(count, .5));
      if (exit) return exit;
    }
  }
  function movePlayer(player: Player, right: number, forward: number, distance: number, jump: boolean, dt: number) {
    const stride = distance / Math.max(1, Math.hypot(right, forward));
    const cos = Math.cos(player.yaw), sin = Math.sin(player.yaw);
    const dx = (right * cos - forward * sin) * stride;
    const dz = (-right * sin - forward * cos) * stride;
    stepPlayer(player, dx, dz, jump && player.grounded, dt);
  }
  function stepPlayer(player: Player, dx: number, dz: number, jump: boolean, dt: number, intent?: {x: number; z: number}) {
    if (jump) {
      player.vy = 5.05;
      player.grounded = false;
    }
    const step = player.grounded ? maxStep : 0;
    let space = clearance(player.x, player.z, player.y, step);

    function move(x: number, z: number, slide = false): boolean {
      if (!allowed(x, z)) return false;
      const next = clearance(x, z, player.y, step);
      if (Math.max(player.y, next.floor) + height > next.ceiling + epsilon) {
        // 竖直残墙的两条局部水平轴，按撞上的面投影再用完整净空复查。
        const p = next.blocker;
        if (slide && p && Math.abs(p.m[5]) > .99999) {
          for (const i of [0, 8]) {
            const nx = p.m[i], nz = p.m[i + 2];
            const extent = (i ? p.box.depth : p.box.width) / 2 + radius * (Math.abs(nx) + Math.abs(nz));
            if (Math.abs((player.x - p.x) * nx + (player.z - p.z) * nz) + epsilon < extent) continue;
            const dot = dx * nx + dz * nz;
            if (move(x - dot * nx, z - dot * nz)) return true;
          }
        }
        return false;
      }
      player.x = x;
      player.z = z;
      space = next;
      return true;
    }

    // 仅在移动残块已穿入玩家且下方没有退路时脱困，优先侧移，整片压下时站到落板上。
    if (space.lift > player.y && space.ceiling < space.floor + height - epsilon) {
      if (framed || intent) {
        // 每帧只执行已查通路径的第一步，落物移开即可中止。
        const stride = Math.min(maxEscapeStep, dt * 6);
        const room = space.fixedCeiling - height - player.y;
        const rise = space.lift - player.y;
        const canRise = rise <= room + epsilon;
        const range = canRise ? Math.min(height, rise) : Infinity;
        const exit = sideExit(player, intent?.x ?? dx, intent?.z ?? dz, stride, range);
        if (exit) {
          player.x += stride * exit.ux;
          player.z += stride * exit.uz;
        } else if (canRise) player.y += Math.min(stride, rise);
        player.vy = 0;
        player.grounded = safe(player);
        return 'escape' as const;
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
    if (!intent || ((dx || dz) && !move(player.x + dx, player.z + dz, true) && dx && dz)) {
      if (dx) move(player.x + dx, player.z);
      if (dz) move(player.x, player.z + dz);
    }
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
  return Object.assign(movePlayer, {safe, refresh, rubble}, playerMotion({step: stepPlayer, ledge, canClimb}));
}
