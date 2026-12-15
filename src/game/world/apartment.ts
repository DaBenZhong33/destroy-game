export interface ApartmentPart {
  id: string;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  color: number;
  material: 'wood' | 'metal' | 'glass' | 'brick' | 'concrete' | 'fabric';
  kind: 'floor' | 'wall' | 'step' | 'rail' | 'fixture' | 'furniture';
}

export const entrances = { deli: -13.5975, lobby: -15.75, laundry: -17.98 } as const;
export const stairs = { x: entrances.lobby, start: 11, count: 20, tread: 0.32, rise: 0.19, width: 2.24 } as const;
const street = 0.15, upper = 3.95, roof = 7.75, slab = 0.18;
const plaster = 0xe2d9c6, oak = 0x996440, dark = 0x383b3c, enamel = 0xe2e6df;

export function buildApartment(): ApartmentPart[] {
  const parts: ApartmentPart[] = [];
  // 输入底面标高，统一输出中心坐标；编号由房间、装置和分件组成。
  function box(id: string, kind: ApartmentPart['kind'], material: ApartmentPart['material'],
               color: number, x: number, base: number, z: number, width: number, height: number, depth: number) {
    parts.push({ id: '120/' + id, kind, material, color, x, y: base + height / 2, z, width, height, depth });
  }

  function floor(id: string, top: number, x0: number, x1: number, z0: number, z1: number, color: number) {
    box('slab/' + id, 'floor', 'concrete', color, (x0 + x1) / 2, top - slab, (z0 + z1) / 2,
      x1 - x0, slab, z1 - z0);
  }
  const landing = stairs.start + stairs.count * stairs.tread;
  floor('ground', street, -22.65, -7.65, 7.7, 19.7, 0xc6bdab);
  floor('2a', upper, -14.55, -7.65, 7.7, 19.7, 0xc7a47b);
  floor('2b', upper, -22.65, -16.95, 7.7, 19.7, 0xb99874);
  floor('front', upper, -16.95, -14.55, 7.7, stairs.start, 0xcbd6d0);
  floor('landing', upper, -16.95, -14.55, landing, 19.7, 0xc8ba9f);
  floor('roof', roof, -22.65, -7.65, 7.7, 19.7, 0x888680);

  // 沿 x 或 z 将墙体按门洞分开，保留过梁，门洞本身不放碰撞代理。
  function wall(id: string, base: number, axis: 'x' | 'z', fixed: number, start: number, end: number,
                doors: number[] = [], color = plaster) {
    const span = (name: string, a: number, b: number, bottom: number) => {
      const alongX = axis === 'x', mid = (a + b) / 2;
      box(id + '/' + name, 'wall', 'brick', color, alongX ? mid : fixed, base + bottom, alongX ? fixed : mid,
        alongX ? b - a : 0.14, upper - street - slab - bottom, alongX ? 0.14 : b - a);
    };
    let from = start;
    for (const center of doors) {
      span('before-' + center, from, center - 0.6, 0);
      span('lintel-' + center, center - 0.6, center + 0.6, 2.35);
      from = center + 0.6;
    }
    span('end', from, end, 0);
  }
  wall('lobby/east', street, 'z', -14.55, 7.9, 19.5);
  wall('lobby/west', street, 'z', -16.95, 7.9, 19.5);
  wall('deli/prep', street, 'x', 15.15, -14.48, -7.85, [-13.35], 0xd1dcd6);
  wall('deli/stock', street, 'z', -10.6, 15.22, 19.5, [17.23], 0xd1dcd6);
  wall('laundry/utility', street, 'x', 15.45, -22.45, -17.02, [-18.28], 0xb3ccd3);
  wall('2a/entry', upper, 'z', -14.55, 7.9, 19.5, [9.43, 18.45]);
  wall('2b/entry', upper, 'z', -16.95, 7.9, 19.5, [18.45]);
  wall('2a/bath/back', upper, 'x', 10.93, -16.88, -14.62, [], 0xb8d2ca);
  wall('2a/bedroom', upper, 'x', 12.5, -14.48, -7.85, [-13.36], 0xd3d7c7);
  wall('2b/bath/east', upper, 'z', -19.85, 16.08, 19.5, [17.55], 0xb8d2ca);
  wall('2b/bath/front', upper, 'x', 16.15, -22.45, -19.92, [], 0xb8d2ca);

  for (let i = 0; i < stairs.count; i++) {
    const top = street + (i + 1) * stairs.rise;
    const z = stairs.start + (i + 0.5) * stairs.tread;
    const id = 'stair/' + (i + 1);
    box(id, 'step', 'concrete', 0xb7a48c, stairs.x, street, z, stairs.width, top - street, stairs.tread);
    for (const d of [-1, 1]) {
      const u = stairs.x + 0.994 * d;
      box(id + '/post/' + d, 'rail', 'metal', dark, u, top, z, 0.048, 0.89, 0.048);
      box(id + '/grip/' + d, 'rail', 'wood', oak, u, top + 0.89, z, 0.082, 0.071, stairs.tread);
      if (i > 0) box(id + '/joint/' + d, 'rail', 'metal', dark, u, top + 0.771, z - 0.16, 0.062, 0.119, 0.062);
    }
  }

  function furniture(id: string, x: number, bottom: number, z: number, w: number, h: number, d: number,
                     color = oak, material: ApartmentPart['material'] = 'wood') {
    box(id, 'furniture', material, color, x, bottom, z, w, h, d);
  }
  function fixture(id: string, x: number, bottom: number, z: number, w: number, h: number, d: number,
                   color = enamel, material: ApartmentPart['material'] = 'metal') {
    box(id, 'fixture', material, color, x, bottom, z, w, h, d);
  }
  function table(id: string, x: number, base: number, z: number, width: number, depth: number, h = 0.75) {
    furniture(id + '/top', x, base + h - 0.07, z, width, 0.07, depth);
    for (const i of [-1, 1]) for (const j of [-1, 1]) {
      furniture(id + '/leg/' + i + '/' + j, x + i * (width / 2 - 0.07), base, z + j * (depth / 2 - 0.07),
        0.066, h - 0.07, 0.066, 0x614435);
    }
  }
  function shelves(id: string, x: number, z: number, rows: number, filled: boolean) {
    const colors = [0xbd4b31, 0xe8c573, 0x54836b, 0x497597];
    for (const d of [-1, 1]) fixture(id + '/end/' + d, x, street, z + d * 1.03, 0.58, rows * 0.36, 0.05, dark);
    for (let j = 0; j < rows; j++) {
      const base = street + j * 0.36;
      fixture(id + '/shelf/' + j, x, base, z, 0.58, 0.045, 2.01, 0xaaafa5);
      if (filled) for (let k = 0; k < 7; k++) {
        furniture(id + '/pack/' + j + '/' + k, x, base + 0.045, z - 0.84 + k * 0.28,
          0.45, 0.19 + ((j + k) % 3) * 0.041, 0.245, colors[(k + j) % colors.length]);
      }
    }
  }

  for (let j = 0; j < 3; j++) for (let k = 0; k < 4; k++) {
    const id = 'lobby/mail/' + j + '/' + k;
    const y = street + 0.78 + j * 0.24, z = 8.71 + k * 0.32;
    fixture(id, -16.79, y, z, 0.18, 0.224, 0.306, 0xb59c6b);
    fixture(id + '/slot', -16.688, y + 0.129, z, 0.024, 0.037, 0.216, dark);
  }
  fixture('lobby/intercom', -14.68, 1.29, 8.41, 0.12, 0.37, 0.23, dark);
  fixture('lobby/notice', -14.67, 1.15, 9.77, 0.1, 1.06, 1.4, 0xa67c50, 'wood');
  for (let k = 0; k < 3; k++) fixture('lobby/note/' + k, -14.726, 1.42 + 0.12 * (k % 2), 9.4 + 0.35 * k,
    0.012, 0.39, 0.255, 0xf4edce, 'fabric');
  fixture('lobby/ceiling', stairs.x, upper - slab - 0.09, 9.51, 0.62, 0.09, 0.62, 0xffedb6, 'glass');
  fixture('landing/ceiling', stairs.x, roof - slab - 0.09, 18.4, 0.62, 0.09, 0.62, 0xffedb6, 'glass');

  shelves('deli/aisle-a', -11.72, 12.4, 4, true);
  shelves('deli/aisle-b', -9.89, 12.4, 4, true);
  fixture('deli/cooler', -8.28, street, 12.41, 0.76, 2.02, 3.57, enamel);
  for (let k = 0; k < 3; k++) fixture('deli/cooler/glass/' + k, -8.68, street + 0.2, 11.24 + 1.17 * k,
    0.04, 1.68, 1.095, 0x52717b, 'glass');
  furniture('deli/counter', -11.4, street, 9.2, 2.24, 0.94, 0.78, 0x34604f);
  fixture('deli/register', -12.04, street + 0.94, 9.2, 0.48, 0.29, 0.46, dark);
  table('deli/prep/worktop', -12.68, street, 18.99, 2.89, 0.9, 0.93);
  fixture('deli/prep/sink', -13.19, street + 0.93, 18.99, 0.88, 0.095, 0.64, 0x929e9c);
  shelves('deli/stock/rack', -8.24, 17.75, 5, false);
  for (let j = 0; j < 2; j++) furniture('deli/stock/crate/' + j, -9.38, street + j * 0.47, 18.98,
    0.85, 0.47, 0.74, 0xb88d5c);

  for (let k = 0; k < 5; k++) {
    const id = 'laundry/washer/' + k;
    const z = 8.78 + k * 1.14;
    fixture(id, -21.91, street, z, 0.98, 1.16, 1.06, 0xb9c7ca);
    fixture(id + '/front', -21.38, street + 0.16, z, 0.08, 0.71, 0.73, 0x415567, 'glass');
    fixture(id + '/panel', -21.4, street + 0.94, z, 0.04, 0.128, 0.73, dark);
  }
  table('laundry/folding', -18.0, street, 12.55, 1.12, 2.55, 0.91);
  furniture('laundry/towels', -18.0, street + 0.91, 12.75, 0.78, 0.21, 0.53, 0x80a5a2, 'fabric');
  fixture('laundry/boiler', -21.67, street, 18.59, 1.26, 2.19, 1.34, 0x8a8882);
  for (let k = 0; k < 3; k++) fixture('laundry/pipe/' + k, -22.29, street, 15.91 + k * 0.29,
    0.137, upper - street - slab, 0.137, k ? dark : 0xad6947);
  furniture('laundry/toolbox', -17.74, street, 18.97, 0.96, 0.54, 0.67, 0xa44938, 'metal');

  function bed(room: string, x: number, z: number, width: number) {
    furniture(room + '/bed/frame', x, upper, z, width + 0.09, 0.3, 2.1, 0x684831);
    furniture(room + '/bed/mattress', x, upper + 0.3, z, width, 0.23, 2, 0xe4d6b9, 'fabric');
    furniture(room + '/bed/quilt', x, upper + 0.53, z + 0.29, width, 0.086, 1.42, 0x537584, 'fabric');
    furniture(room + '/bed/pillow', x, upper + 0.53, z - 0.71, width * 0.71, 0.134, 0.45, enamel, 'fabric');
  }
  function kitchen(room: string, x: number, z: number) {
    furniture(room + '/kitchen', x, upper, z, 2.98, 0.86, 0.72, 0x728989);
    fixture(room + '/worktop', x, upper + 0.86, z, 3.06, 0.062, 0.78);
    fixture(room + '/hob', x - 0.69, upper + 0.922, z, 0.79, 0.041, 0.56, dark);
    fixture(room + '/sink', x + 0.66, upper + 0.922, z, 0.81, 0.061, 0.53, 0x929e9c);
  }
  function bath(room: string, x: number, z: number) {
    fixture(room + '/bath/shower', x + 0.57, upper, z + 0.56, 0.98, 0.12, 0.98, enamel, 'concrete');
    fixture(room + '/bath/screen', x + 0.57, upper + 0.12, z + 1.024, 0.98, 1.83, 0.052, 0x90afb2, 'glass');
    fixture(room + '/bath/toilet', x + 0.48, upper, z + 2.45, 0.74, 0.49, 0.54, enamel, 'concrete');
    fixture(room + '/bath/basin', x + 1.66, upper, z + 2.53, 0.76, 0.88, 0.58, enamel, 'concrete');
  }
  bath('2a', -16.88, 7.9);
  bed('2a', -10.45, 9.34, 1.65);
  furniture('2a/wardrobe', -8.25, upper, 10.74, 0.7, 2.24, 2.36, 0x915d43);
  furniture('2a/sofa/seat', -13.77, upper, 15.27, 1.03, 0.46, 2.56, 0x54776a, 'fabric');
  furniture('2a/sofa/back', -14.137, upper + 0.46, 15.27, 0.292, 0.51, 2.56, 0x405f59, 'fabric');
  table('2a/coffee', -12.15, upper, 15.28, 0.77, 1.42, 0.42);
  table('2a/dining', -9.83, upper, 14.54, 1.77, 0.83);
  for (const d of [-1, 1]) furniture('2a/chair/' + d, -9.83, upper, 14.54 + d * 0.76, 0.48, 0.46, 0.45);
  kitchen('2a', -9.76, 19.04);
  fixture('2a/fridge', -11.91, upper, 18.95, 0.93, 1.97, 0.86);
  bath('2b', -22.45, 16.22);
  bed('2b', -21.13, 9.56, 1.43);
  table('2b/desk', -18.61, upper, 8.47, 1.89, 0.88);
  furniture('2b/stool', -18.62, upper, 9.38, 0.52, 0.46, 0.46);
  furniture('2b/wardrobe', -17.48, upper, 12.55, 0.76, 2.14, 1.85);
  kitchen('2b', -20.81, 15.64);
  return parts;
}
