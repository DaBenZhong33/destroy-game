import type { ApartmentPart as Part } from './apartment.ts';
import { baseId } from '../destruction/structure.ts';

const width = 1.12, height = 2.08, trim = .07, bar = .06;
const clear = width - 2 * trim, glassHeight = (height - 2 * trim - bar) / 2;
const faces = [
  { name: 'front', fixed: 7.8, ground: [], upstairs: [-21.3,-18.4,-15.75,-13.1,-10.65,-8.8] },
  { name: 'back', fixed: 19.6, ground: [-20.1,-18.05,-15.75,-12.8,-9.35], upstairs: [-20.1,-18.05,-15.75,-12.8,-9.35] },
  { name: 'west', fixed: -22.55, ground: [9.15,11.95,14.25,17.35], upstairs: [9.15,11.95,14.25,17.35,18.85] },
  { name: 'east', fixed: -7.75, ground: [14.41,16.6,18.5], upstairs: [9.1,11.9,14.41,16.6,18.5] },
];
const openings = faces.flatMap(({name, fixed, ground, upstairs}) =>
  [...ground, ...upstairs].map((u, i) => ({
    id: `shell/window/${name}/${i}/`,
    wall: name === 'east' && u < 12.7 ? 'shell/east/top' : 'shell/' + name,
    alongX: name === 'front' || name === 'back',
    sign: name === 'front' || name === 'west' ? -1 : 1,
    fixed, u, y: i < ground.length ? 1.98 : 5.80,
  })));

export function installWindows(parts: Part[]): Part[] {
  const result = parts.slice();
  for (const w of openings) {
    function box(name: string, offset: number, rise: number, span: number, h: number,
                 thickness: number, material: Part['material'], color: number, outward = 0) {
      const u = w.u + offset, fixed = w.fixed + outward * w.sign;
      result.push({id: w.id + name, material, kind: 'fixture', color, y: w.y + rise, height: h,
        x: w.alongX ? u : fixed, z: w.alongX ? fixed : u,
        width: w.alongX ? span : thickness, depth: w.alongX ? thickness : span});
    }
    for (const d of [-1, 1]) {
      box(d < 0 ? 'left' : 'right', d*(width-trim)/2, 0, trim, height, .18, 'metal', 0x343b3a);
      box(d < 0 ? 'bottom' : 'top', 0, d*(height-trim)/2, clear, trim, .18, 'metal', 0x343b3a);
      box(d < 0 ? 'lower' : 'upper', 0, d*(glassHeight+bar)/2, clear, glassHeight, .032, 'glass', 0xb7e6eb);
    }
    box('middle', 0, 0, clear, bar, .14, 'metal', 0x343b3a);
    box('sill', 0, -height/2-.06, width+.22, .12, .19, 'concrete', 0xc9bba4, .195);
  }
  return result;
}

// 窗洞跨越分区时分别裁剪，保留原有墙号和已凿浅的法向厚度。
export function openWindows(part: Part): Part[] {
  if (part.kind !== 'wall' || !part.id.startsWith('shell/')) return [part];
  const wall = baseId(part.id);
  let boxes = [part];
  for (const w of openings) {
    if (w.wall !== wall) continue;
    const axis = w.alongX ? 'x' : 'z', size = w.alongX ? 'width' : 'depth';
    const remaining: Part[] = [];
    for (const b of boxes) {
      const x0 = b[axis] - b[size]/2, x1 = x0 + b[size];
      const y0 = b.y - b.height/2, y1 = y0 + b.height;
      const left = Math.max(x0, w.u - width/2), right = Math.min(x1, w.u + width/2);
      const bottom = Math.max(y0, w.y - height/2), top = Math.min(y1, w.y + height/2);
      if (right-left < 1e-7 || top-bottom < 1e-7) {
        remaining.push(b);
        continue;
      }
      function keep(a: number, c: number, low: number, high: number) {
        if (c-a > 1e-7 && high-low > 1e-7) remaining.push({...b, [axis]: (a+c)/2,
          [size]: c-a, y: (low+high)/2, height: high-low});
      }
      keep(x0, x1, y0, bottom);
      keep(x0, x1, top, y1);
      keep(x0, left, bottom, top);
      keep(right, x1, bottom, top);
    }
    boxes = remaining;
  }
  return boxes;
}
