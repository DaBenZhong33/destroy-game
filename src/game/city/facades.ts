import { Color, type Scene } from 'three/webgpu';
import { Attachments, Blocks, Front } from '../assets/facadeGeometry.ts';
import { brickTexture, frontageTexture, shops } from '../assets/facadeTextures.ts';
import { frontage, StreetFront } from '../world/frontage.ts';
import { prepare } from '../gameplay/walk.ts';
import type { Building } from './types';

const bricks = ['#cc8062', '#c9b89d', '#c17354', '#dfb67e', '#be776c', '#ba9c7e', '#ad6650', '#e1daca'];
const iron = '#2d3234';
const stone = '#c9bba4';

function hash(id: string) {
  let value = 0;
  for (const c of id) value = (Math.imul(value, 31) + c.charCodeAt(0)) >>> 0;
  return value;
}

function cornice(f: Front, top: number, main: boolean) {
  const w = f.length;
  f.strip(w / 2, top - 0.18, 0, w + 0.09, 0.37, 0.35, iron);
  f.strip(w / 2, top, 0, w + 0.3, 0.13, 0.65, stone);
  f.strip(w / 2, top - 0.41, 0, w + 0.08, 0.09, 0.46, iron);
  if (main || f.distance < 33) {
    const count = Math.round(w / 0.44);
    for (let i = 0; i < count; i++) {
      f.box((i + 0.5) * w / count, top - 0.19, 0.2, 0.135, 0.27, 0.14, '#535554');
    }
  }
}

function windows(f: Front, floor: number, base: number, rise: number, seed: number, near: boolean) {
  const n = Math.max(1, Math.round(f.length / 2.24));
  const spacing = f.length / n, h = Math.min(2.08, rise * 0.61), w = Math.min(1.16, spacing * 0.59);
  const center = base + rise * 0.49;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) * spacing, index = seed + i * 7 + floor * 17;
    f.mount(u, center, () => {
      f.panel(u, center, 0.023, w, h, (index ^ (index >>> 5)) & 7);
      if (!near) return;
      const sill = center - h / 2;
      f.box(u, sill - 0.052, 0.068, w + 0.22, 0.118, 0.24, stone);
      f.box(u, center + h / 2 + 0.083, 0.05, w + 0.26, 0.165, 0.18, seed % 3 ? stone : '#855140');
      for (const d of [-1, 1]) f.box(u + d * w * 0.5, center, 0.043, 0.05, h, 0.085, iron);
      if (index % 5 !== 1) return;
      f.box(u, sill + 0.18, 0.235, 0.69, 0.36, 0.48, '#d4d0bf');
      f.box(u, sill + 0.17, 0.477, 0.56, 0.24, 0.018, '#5f6767');
      for (let k = 0; k < 5; k++) f.box(u, sill + 0.07 + k * 0.045, 0.493, 0.56, 0.013, 0.018, '#bcbeb3');
    });
  }
}

function escape(f: Front, floors: number, rise: number) {
  const u = f.length / 2, w = Math.min(f.length - 1.0, 4.6);
  for (let i = 0; i < floors; i++) {
    const y = 4.05 + rise * i;
    f.box(u, y, 0.55, w, 0.11, 1.1, iron);
    for (const h of [0.16, 0.99]) f.box(u, y + h, 1.08, w, 0.044, 0.044, iron);
    const count = Math.floor(w / 0.18);
    for (let k = 0; k <= count; k++) f.box(u - w / 2 + w * k / count, y + 0.5, 1.08, 0.024, 1, 0.024, iron);
    for (const side of [-1, 1]) {
      const edge = u + side * (w / 2 - 0.03);
      f.box(edge, y + 0.99, 0.55, 0.042, 0.044, 1.08, iron);
      f.box(edge, y - 0.36, 0.48, 0.055, 0.054, 1.12, iron, 0, -0.61);
      for (let k = 0; k < 6; k++) f.box(edge, y + 0.5, 0.09 + 0.17 * k, 0.024, 1, 0.024, iron);
    }
    if (i === floors - 1) break;
    const run = w * 0.68, dir = i % 2 === 0 ? 1 : -1;
    for (const v of [0.25, 0.94]) {
      f.box(u, y + rise / 2, v, Math.hypot(rise, run), 0.104, 0.045, iron, dir * Math.atan2(rise, run));
      f.box(u, y + rise / 2 + 0.72, v, Math.hypot(rise, run), 0.04, 0.04, iron, dir * Math.atan2(rise, run));
    }
    for (let k = 1; k < 15; k++) {
      f.box(u + run * (k / 15 - 0.5) * dir, y + rise * k / 15, 0.59, 0.24, 0.054, 0.71, iron);
    }
  }
  const ladder = u + w / 2 - 0.52;
  for (const d of [-0.24, 0.24]) f.box(ladder + d, 3.8, 1.15, 0.048, 2.8, 0.046, iron);
  for (let k = 0; k < 10; k++) f.box(ladder, 2.45 + k * 0.29, 1.15, 0.52, 0.036, 0.044, iron);
}

function shop(f: Front, left: number, width: number, kind: number, near: boolean, awning: boolean, entry = false) {
  const center = left + width / 2;
  const color = shops[kind][1];
  const count = Math.max(2, Math.round(width / 1.92));
  const step = (width - 0.24) / count;
  const height = 2.28;
  for (let k = 0; k < count; k++) {
    const u = left + 0.12 + (k + 0.5) * step;
    const tile = kind === 0 ? (k % 2 === 0 ? 11 : 8) : kind === 1 ? 9 : (kind === 2 ? 10 : 11);
    if (kind > 1) f.panel(u, 1.58, 0.037, step, height, tile);
    if (near) {
      f.box(u - step / 2, 1.52, 0.08, 0.075, 2.47, 0.13, iron);
      f.box(u, 2.32, 0.075, step, 0.075, 0.1, iron);
    }
  }
  if (!entry) f.strip(center, 0.295, 0.075, width, 0.35, 0.16, color);
  f.mount(center, 3.13, () => {
    f.box(center, 3.13, 0.12, width, 0.83, 0.25, color);
    f.panel(center, 3.15, 0.252, width - 0.18, 0.76, 16 + kind);
  });
  for (const d of [-1, 1]) f.box(center + d * (width / 2 - 0.079), 1.49, 0.098, 0.16, 2.75, 0.22, color);
  if (!near) return;
  f.strip(center, 2.716, 0.13, width, 0.083, 0.29, iron);
  if (!entry) f.strip(center, 0.457, 0.118, width, 0.076, 0.2, stone);
  if (entry) {
    const door = left + 0.12 + step * (kind === 0 ? count - 0.5 : 0.5);
    for (const d of [-.64, .64]) f.box(door + d, 1.325, .09, .08, 2.35, .18, iron);
    f.box(door, 2.54, .095, 1.36, .08, .19, iron);
    f.box(door, 0.168, 0.174, 1.32, 0.052, 0.342, stone);
  }
  if (!awning) return;
  const n = kind === 0 ? Math.round(width / 0.32) : 1;
  for (let i = 0; i < n; i++) {
    const cloth = i % 2 === 0 ? color : '#f9efcf';
    const u = left + (i + 0.5) * width / n;
    f.mount(u, 2.716, () => {
      f.box(u, 2.566, 0.61, width / n, 0.057, 1.11, cloth, 0, 0.31);
      f.box(u, 2.303, 1.133, width / n, 0.205, 0.055, cloth);
      f.box(u, 2.2, 1.132, width / n, 0.048, 0.066, '#d2b67c');
    });
  }
}

function apartment(f: Front) {
  const w = f.length, door = w * (f.cornerLeft ? 0.54 : 0.46);
  const left = f.cornerLeft ? 0 : door + 1.2;
  const width = w * 0.54 - 1.2;
  shop(f, left, width, 0, true, true, true);
  shop(f, f.cornerLeft ? door + 1.2 : 0, w * 0.46 - 1.2, 1, true, false, true);
  f.box(door, 3.07, 0.035, 2.4, 1.14, 0.096, '#453e35');
  for (const d of [-0.91, 0.91]) {
    f.box(door + d, 1.85, 0.096, 0.37, 3.45, 0.21, stone);
    f.box(door + d, 0.42, 0.127, 0.42, 0.54, 0.26, '#81796c');
  }
  f.mount(door, 3.15, () => {
    f.box(door, 3.15, 0.136, 1.5, 0.8, 0.2, '#123e36');
    f.panel(door, 3.15, 0.241, 0.9, 0.8, 14);
  });
  f.box(door + 0.91, 1.4, 0.23, 0.21, 0.36, 0.074, '#364043');
  for (let k = 0; k < 4; k++) f.box(door + 0.91, 1.28 + 0.075 * k, 0.27, 0.144, 0.036, 0.01, '#c5c1ac');
  f.panel(left + width * 0.38, 1.24, 0.053, 0.48, 0.79, 15);
  const blade = f.cornerLeft ? 0.37 : w - 0.37;
  for (const y of [3.71, 5.3]) f.box(blade, y, 0.76, 0.071, 0.08, 1.54, iron);
}

function waterTower(batch: Blocks, x: number, y: number, z: number) {
  for (const dx of [-0.86, 0.86]) {
    for (const dz of [-0.86, 0.86]) {
      batch.trim.add(x + dx, y + 0.86, z + dz, 0.14, 1.74, 0.14, iron);
    }
    for (const dir of [-1, 1]) batch.trim.add(x, y + 0.84, z + dx, 2.32, 0.056, 0.06, iron, 0, dir * 0.76);
  }
  batch.tanks.add(x, y + 3.09, z, 1.39, 2.92, 1.39, '#956646');
  for (let i = 0; i < 6; i++) batch.tanks.add(x, y + 1.71 + i * 0.55, z, 1.42, 0.059, 1.42, iron);
  batch.caps.add(x, y + 4.96, z, 1.55, 0.85, 1.55, '#504941');
}

function decorate(f: Front, top: number, seed: number, main: boolean, primary: boolean) {
  const w = f.length;
  const near = f.street && f.distance < 52;
  if (w < 1.54 || top < 3.7) return;
  if (f.street) {
    cornice(f, top, main);
    f.strip(w / 2, 3.65, 0, w + 0.06, 0.21, 0.55, stone);
    if (main && primary) apartment(f);
    else if (main) {
      const span = Math.min(5, w * 0.47);
      shop(f, f.cornerLeft ? 0 : w - span, span, 0, true, true);
      const u = f.cornerLeft ? span : 0;
      f.strip(u + (w - span) / 2, 0.364, 0.01, w - span, 0.44, 0.19, stone);
    } else if (w >= 3.5) {
      const count = Math.ceil(w / 11);
      for (let j = 0; j < count; j++) {
        const kind = 2 + (seed + j * 3) % (shops.length - 2);
        shop(f, w * j / count, w / count, kind, near, near && kind % 3 === 0);
      }
    }
  }
  if (top < 5.85) return;
  const floors = Math.max(1, Math.round((top - 3.78) / 3.26));
  const rise = (top - 3.78) / floors;
  for (let floor = f.street ? 0 : -1; floor < floors; floor++) {
    if (!main) windows(f, floor, 3.78 + floor * rise, rise, seed, near);
  }
  if (near && w > 5 && (main ? !primary : seed % 3 !== 0)) {
    escape(f, floors, rise);
  }
  if (near && w > 5) {
    const u = w - 0.13;
    f.strip(u, top / 2, 0.197, 0.1, top - 0.17, 0.11, '#5c5b56');
    for (let i = 1; i < top; i += 2.42) f.box(u, i, 0.19, 0.17, 0.054, 0.16, iron);
  }
}

export function buildFacades(scene: Scene, buildings: readonly Building[]) {
  const motion = new Attachments();
  const fixed = new Blocks(), moving = new Blocks(motion);
  const local = frontage();
  const lots = buildings.map(prepare);
  const occupied = (x: number, z: number) => lots.some(hit => hit(x, z, 0));
  for (const building of buildings) {
    const { id, height, rings } = building;
    const main = id === '120', seed = hash(id);
    const batch = main ? moving : fixed;
    const color = new Color(main ? '#d07854' : bricks[seed % bricks.length]);
    const fronts: Front[] = [];
    if (!main) batch.walls.roof(rings, height);
    for (const [index, ring] of rings.entries()) {
      // 统一外环顺时针，内环反向；面板文字和法线始终朝室外。
      const area = ring.reduce((sum, [x, z], i) => {
        const [nx, nz] = ring[(i + 1) % ring.length];
        return sum + x * nz - nx * z;
      }, 0);
      const path = (area > 0) === (index === 0) ? [...ring].reverse() : ring;
      for (const [i, [x, z]] of path.entries()) {
        const [nx, nz] = path[(i + 1) % path.length];
        if (Math.hypot(nx - x, nz - z) < 0.001) continue;
        if (!main && index === 0) {
          const face = new StreetFront(batch, x, z, nx, nz, id, local, height);
          if (face.reachable(occupied)) {
            fronts.push(face);
            continue;
          }
        }
        if (!main) batch.walls.quad(x, z, nx, nz, -0.04, height + 0.04, color);
        if (index === 0) fronts.push(new Front(batch, x, z, nx, nz));
      }
    }
    const primary = fronts.filter(f => f.street).sort((a, b) => b.length - a.length)[0];
    for (const f of fronts) {
      decorate(f, height, seed, main, f === primary);
      if (f instanceof StreetFront) f.masonry(fixed, height, color);
    }
    if (primary && (main || (seed % 5 === 0 && primary.length > 8 && height > 12))) {
      const ring = rings[0];
      const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]);
      const x = main ? Math.max(...xs) - 3.4 : (Math.max(...xs) + Math.min(...xs)) / 2;
      const z = main ? Math.min(...zs) + 3.5 : (Math.max(...zs) + Math.min(...zs)) / 2;
      if (main) motion.group(x, height, z, () => waterTower(batch, x, height, z));
      else waterTower(batch, x, height, z);
    }
  }
  const atlas = frontageTexture(), brick = brickTexture();
  fixed.finish(scene, atlas, brick);
  moving.finish(scene, atlas);
  return Object.assign(motion, local.finish(scene, atlas, brick), {atlas});
}
