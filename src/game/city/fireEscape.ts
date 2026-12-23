import type { Front } from '../assets/facadeGeometry.ts';

const iron = '#2d3234';

export function fireEscape(f: Front, floors: number, rise: number, position = .5) {
  const u = f.length * position, w = Math.min(2*Math.min(u,f.length-u) - 1.0, 4.6);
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
