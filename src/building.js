const brick = 0xb85d43, stone = 0xead3ae, iron = 0x263138, brass = 0xdbad65;
const jade = 0x154a42, enamel = 0x216557, plaster = 0xe6d8bb, oak = 0x995838;
const masonry = { solid: true, kind: 'brick', texture: 'brick' };
const wood = { solid: true, kind: 'wood', texture: 'wood' };
const slab = { solid: true, kind: 'stone', texture: 'concrete' };
const glass = { solid: true, kind: 'glass', opacity: 0.42 };
const group = id => ({ group: 'orchard-' + id });
const halfPi = Math.PI * 0.5;

// The apartment stairwell is kept separate from the shop: the wall between
// them is made of individual sections, each with its own skirting and trim.
export function buildApartment(w) {
  interiorShell(w);
  stairs(w);
  streetLevel(w);
  upperFacade(w);
  fireEscape(w);
  roof(w);
  shop(w);
  apartment(w);
}

function interiorShell(w) {
  const box = (...args) => w.box(...args);
  const floor = (x, z, width, depth, tile = false) =>
    box(x, 3.69, z, width, 0.22, depth, tile ? 0xbfbeb5 : 0xd69e67,
      { ...slab, texture: tile ? 'tile' : 'wood', kind: tile ? 'stone' : 'wood' });

  box(-2, -0.025, -6, 15.98, 0.07, 11.98, 0xd6d2bf, { texture: 'tile', solid: true });
  for (let i = 0; i < 4; i++) {
    const z = -1.5 - i * 3;
    for (let j = 0; j < 3; j++) floor(-10 + (j + 0.5) * 3.2, z, 3.2, 3);
    floor(4.2, z, 3.6, 3, true);
    for (const y of [0.95, 2.85, 4.75, 6.65]) {
      box(-9.85, y, z, 0.3, 1.9, 3, brick, masonry);
      box(-8 + 4 * i, y, -11.85, 4, 1.9, 0.3, brick, masonry);
    }
    box(5.85, 1.9, z, 0.3, 3.8, 3, brick, masonry);
    box(-2, 7.49, z, 16, 0.22, 3, 0xc6bba9, slab);
  }
  floor(1, -1.9, 2.8, 3.8, true);
  floor(1, -11.2, 2.8, 1.6, true);

  for (const x of [-0.5, 2.5]) {
    for (let i = 0; i < 8; i++) {
      const z = -0.75 - 1.5 * i;
      for (const y of [0, 3.8]) {
        if (i === 7 || (y && i === 6)) continue;
        const g = group('wall-' + x + '-' + i + '-' + y);
        box(x, y + 0.59, z, 0.19, 1.18, 1.5, 0x6d897c, { ...slab, ...g });
        box(x, y + 0.09, z, 0.23, 0.18, 1.5, 0x343e3a, g);
        box(x, y + 1.15, z, 0.24, 0.08, 1.5, 0x465b51, g);
        const upper = group('plaster-' + x + '-' + i + '-' + y);
        box(x, y + 1.76, z, 0.19, 1.16, 1.5, plaster, { ...slab, ...upper });
        if (x < 0 && i === 1 && !y) {
          const board={...group('lobby-board'),attachedTo:upper.group};
          box(-0.374, 1.747, z, 0.071, 0.916, 1.219, 0x594337, {...board,kind:'wood'});
          box(-0.327, 1.747, z, 0.028, 0.82, 1.117, 0xb8854e, board);
          for (let k = 0; k < 5; k++) {
            const y0 = k < 2 ? 1.92 : 1.56;
            const z0 = z + (k < 2 ? (k - 0.5) * 0.5 : (k - 3) * 0.346);
            const color = [0xf4efe2, 0xddd49b, 0x96c1be, 0xfcf3d4, 0xeeb683][k];
            box(-0.302, y0, z0, 0.016, 0.295, k < 2 ? 0.41 : 0.254, color, board);
            box(-0.289, y0 + 0.118, z0, 0.016, 0.03, 0.03, 0xb23429, board);
            for (let n = 0; n < 4; n++) box(-0.291, y0 + 0.045 - n * 0.037, z0, 0.009, 0.009,
              k < 2 ? 0.312 : 0.18, 0x716457, board);
          }
        }
        box(x, y + 2.96, z, 0.19, 1.24, 1.5, plaster, slab);
      }
    }
  }
  for (let i = 0; i < 2; i++) {
    const g = group('entrance-light-' + i);
    const y = 3.54 + i * 3.8;
    box(1, y, -1.75, 1.25, 0.08, 0.38, iron, { ...g, kind: 'metal' });
    box(1, y - 0.06, -1.75, 1.14, 0.05, 0.31, 0xffedbd, { ...g, unlit: true });
  }
  for (const z of [-5.3, -8.8]) {
    const g = group('stair-light-' + z);
    box(1, 7.33, z, 1.25, 0.1, 0.38, iron, { ...g, kind: 'metal' });
    box(1, 7.26, z, 1.14, 0.05, 0.31, 0xffedbd, { ...g, unlit: true });
  }
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      const z = -1.08 - 0.4 * i, y = 1.03 + j * 0.28;
      const g = group('mail-' + i + j);
      box(2.31, y, z, 0.2, 0.267, 0.39, 0x646c69, { ...g, kind: 'metal', solid: true });
      box(2.202, y + 0.052, z, 0.02, 0.03, 0.255, 0x292c2b, g);
      box(2.202, y - 0.045, z, 0.02, 0.055, 0.14, 0xe1dbbe, g);
      box(2.2, y - 0.045, z + 0.124, 0.024, 0.037, 0.037, brass, g);
    }
  }
  const mat = group('welcome');
  box(1, 0.026, -0.83, 1.7, 0.035, 1.08, 0x4a392c, { ...mat, kind: 'cloth' });
  for (let i = 0; i < 11; i++) box(1, 0.046, -0.4 - i * 0.085, 1.56, 0.008, 0.035, 0x78553b, mat);
  const number = group('floor-two');
  box(1, 5.42, -11.66, 0.74, 0.86, 0.06, jade, { ...number, kind: 'metal' });
  w.sign(1, 5.42, -11.625, 0.62, 0.71, '2', '#fff6db', 'transparent', number);
}

function stairs(w) {
  const rise = 0.19, run = 0.33, pitch = Math.atan2(rise, run);
  for (let i = 0; i < 20; i++) {
    const y = (i + 1) * rise, z = -3.8 - (i + 0.5) * run;
    const g = group('step-' + i);
    w.box(1, y - 0.103, z, 2.7, 0.206, run, 0xb1a18e, { ...g, ...slab });
    w.box(1, y - 0.025, z + 0.14, 2.72, 0.05, 0.077, 0x564e40, g);
    for (const x of [-0.19, 2.19]) {
      const rail = group('rail-' + x + '-' + Math.floor(i / 4));
      w.box(x, y + 0.45, z, 0.048, 0.9, 0.048, iron, { ...rail, kind: 'metal' });
      if (i % 4 !== 0) continue;
      const length = 4 * Math.hypot(rise, run);
      w.box(x, y + 1.185, z - 1.5 * run, 0.087, 0.087, length, oak, { ...rail, rx: pitch });
      w.box(x, y + 0.45, z - 1.5 * run, 0.04, 0.04, length, iron, { ...rail, rx: pitch });
    }
  }
  for (const x of [-0.19, 2.19]) {
    const g = group('newel-' + x);
    w.box(x, 0.56, -3.79, 0.14, 1.12, 0.14, iron, { ...g, kind: 'metal', solid: true });
    w.cyl(x, 1.15, -3.79, 0.11, 0.11, 0.085, brass, g);
  }
  const g = group('balustrade');
  for (let i = 0; i < 15; i++) {
    w.box(-0.33 + i * 0.19, 4.31, -3.72, 0.048, 1.02, 0.048, iron,
      { ...g, kind: 'metal', solid: i % 2 === 0 });
  }
  w.box(1, 4.83, -3.72, 2.8, 0.103, 0.103, oak, g);
}

function streetLevel(w) {
  // Timber shopfront with a deep, striped awning and a projecting blade sign.
  const store = group('deli-header');
  w.box(-5.2, 3.36, -0.055, 9.55, 0.88, 0.4, jade, { ...store, ...wood });
  for (const y of [3.02, 3.73]) w.box(-5.2, y, 0.19, 9.55, 0.045, 0.075, brass, store);
  w.sign(-5.2, 3.4, 0.158, 7.8, 0.68, 'ORCHARD  DELI', '#fff0c6', 'transparent', store);
  for (const x of [-8.96, -1.44]) {
    for (const y of [3.33, 3.435]) w.box(x, y, 0.16, 0.88, 0.036, 0.037, brass, store);
  }
  for (const x of [-9.76, -5.7, -3.9, -0.73]) {
    const g = group('deli-post-' + x);
    w.box(x, 1.48, -0.09, 0.27, 2.96, 0.32, jade, { ...wood, ...g });
    w.box(x, 0.28, -0.04, 0.37, 0.56, 0.38, enamel, g);
    w.box(x, 2.78, -0.04, 0.37, 0.22, 0.42, enamel, g);
  }
  for (const [cx, width] of [[-7.73, 3.84], [-2.315, 2.94]]) {
    const base = group('deli-sill-' + cx);
    w.box(cx, 0.285, -0.095, width, 0.57, 0.21, jade, { ...base, ...wood });
    w.box(cx, 0.585, -0.055, width, 0.075, 0.36, enamel, base);
    for (let i = 0; i < 2; i++) {
      const x = cx + width * (i - 0.5) * 0.5;
      w.box(x, 1.78, -0.125, width * 0.5, 2.36, 0.045, 0x65a6ae, glass);
      w.box(x, 0.28, 0.017, width * 0.5 - 0.16, 0.37, 0.03, enamel, base);
    }
    w.box(cx, 1.77, -0.092, 0.083, 2.34, 0.095, jade, { ...wood });
    w.box(cx, 2.3, -0.09, width, 0.075, 0.095, jade, { ...wood });
  }
  const shade = group('deli-canopy');
  for (let i = 0; i < 23; i++) {
    const x = -9.98 + (i + 0.5) * 9.5 / 23, color = i % 2 ? 0xf8e4b1 : 0x16715c;
    w.box(x, 2.8, 0.67, 9.5 / 23, 0.048, 1.32, color, { ...shade, kind: 'cloth', rx: 0.31 });
    w.box(x, 2.495, 1.293, 9.5 / 23, 0.215, 0.055, color, shade);
  }
  const blade = group('deli-blade');
  for (const y of [3.3, 5.4]) w.box(-9.63, y, 0.85, 0.105, 0.105, 1.8, iron, { ...blade, kind: 'metal' });
  w.box(-9.63, 4.35, 1.3, 0.23, 2.07, 0.87, 0xba3926, blade);
  for (let i = 0; i < 4; i++) {
    w.sign(-9.5, 5.08 - i * 0.485, 1.3, 0.6, 0.45, 'DELI'[i], '#fff0cb', 'transparent',
      { ...blade, ry: halfPi });
  }

  const entry = group('portal');
  w.box(1, 3.24, -0.035, 3.32, 1.12, 0.42, stone, { ...slab, ...entry });
  w.box(1, 3.055, 0.201, 2.56, 0.49, 0.085, 0x253f39, entry);
  w.sign(1, 3.055, 0.253, 0.99, 0.38, '120', '#ffdf9e', 'transparent', entry);
  w.box(1, 3.53, 0.14, 3.38, 0.17, 0.54, 0xf2dbb1, entry);
  for (const x of [-0.35, 2.35]) {
    const g = group('portal-jamb-' + x);
    w.box(x, 1.38, -0.05, 0.51, 2.76, 0.44, stone, { ...slab, ...g });
    w.box(x, 1.42, 0.19, 0.31, 2.08, 0.065, 0xf2dfbf, g);
    w.box(x, 0.185, 0.045, 0.61, 0.37, 0.64, 0x9f8f78, g);
    w.box(x, 2.612, 0.05, 0.66, 0.19, 0.57, 0xc3af8c, g);
    const l = group('sconce-' + x);
    w.box(x, 2.13, 0.27, 0.17, 0.36, 0.11, iron, { ...l, kind: 'metal' });
    w.cyl(x, 2.07, 0.449, 0.126, 0.099, 0.31, 0xffdfa0, { ...l, unlit: true });
    w.cyl(x, 2.274, 0.449, 0.045, 0.19, 0.12, iron, l);
    w.cyl(x, 1.881, 0.449, 0.132, 0.07, 0.08, iron, l);
  }
  for (const x of [2.85, 5.75]) w.box(x, 1.9, -0.155, 0.5, 3.8, 0.31, brick, masonry);
  w.box(4.3, 0.42, -0.15, 2.4, 0.84, 0.3, brick, masonry);
  w.box(4.3, 3.39, -0.15, 2.4, 0.82, 0.3, brick, masonry);
  windowUnit(w, 4.3, 0.84, 0, 2.4, 2.14, 0, true, 3);
}

// Local x runs along the facade; local z points out of the building.
function windowUnit(w, x, y, z, width, height, side, open, variant) {
  const g = group('frame-' + x + '-' + y + '-' + z);
  const part = (u, v, d, a, b, c, color, opt = g) => {
    if (side) w.box(x + d, y + v, z - u, c, b, a, color, opt);
    else w.box(x + u, y + v, z + d, a, b, c, color, opt);
  };
  const tint = [0x446271, 0x394b53, 0x537382, 0x344451, 0x496878][variant % 5];
  part(0, height / 2, -0.115, width - 0.07, height, 0.06, open ? 0x6595a2 : tint,
    open ? { ...glass, opacity: 0.52 } : { ...g, kind: 'glass' });
  for (const s of [-1, 1]) {
    part(s * (width - 0.075) / 2, height / 2, -0.059, 0.087, height, 0.145, iron,
      { ...g, kind: 'metal' });
  }
  part(0, height * 0.51, -0.045, width, 0.082, 0.13, iron);
  part(0, height * 0.5, -0.06, 0.06, height, 0.105, iron);
  part(0, height + 0.078, 0.035, width + 0.32, 0.165, 0.27, stone);
  part(0, height + 0.205, 0.046, width + 0.42, 0.097, 0.32, 0xf1d6a9);
  part(0, -0.04, 0.028, width + 0.26, 0.139, 0.38, 0xdac2a3);
  if (!open && variant % 3 !== 1) {
    const curtain = variant % 2 ? 0xbca47e : 0xd4c6ae;
    const h = variant % 4 === 0 ? 0.88 : 0.41;
    part(0, height - h * 0.5, -0.078, width - 0.14, h, 0.009, curtain);
  }
  if (variant % 6 === 1) {
    const ac = group('ac-' + x + '-' + y + '-' + z);
    part(-0.15, 0.227, 0.138, 0.92, 0.44, 0.54, 0xc9c4ae, { ...ac, kind: 'metal' });
    part(-0.21, 0.225, 0.42, 0.68, 0.31, 0.016, 0x454d4d, ac);
    for (let i = 0; i < 5; i++) part(-0.21, 0.124 + i * 0.05, 0.432, 0.68, 0.018, 0.025, 0x949991, ac);
  }
}

function upperFacade(w) {
  for (let level = 1; level <= 3; level++) {
    const y = level * 3.8;
    if (level !== 1) {
      w.box(-9.85, y + 1.9, -6, 0.3, 3.8, 12, brick, masonry);
      w.box(-2, y + 1.9, -11.85, 16, 3.8, 0.3, brick, masonry);
    }
    for (const side of [0, 1]) {
      const n = side ? 4 : 6, spacing = side ? 3 : 16 / 6;
      const width = 1.46, pier = spacing - width;
      const face = (u, v, a, b, d, c, color, opt) => {
        if (side) w.box(6 + d, y + v, -u, c, b, a, color, opt);
        else w.box(-10 + u, y + v, 0 + d, a, b, c, color, opt);
      };
      for (let i = 0; i < n; i++) {
        const u = spacing * (i + 0.5);
        face(u, 0.394, spacing, 0.788, -0.155, 0.31, brick, masonry);
        face(u, 3.39, spacing, 0.82, -0.155, 0.31, brick, masonry);
        const start = i === 0 ? 0 : i * spacing - pier / 2;
        const extent = i === 0 ? pier / 2 : pier;
        face(start + extent / 2, 1.884, extent, 2.192, -0.155, 0.31, brick, masonry);
        if (i + 1 === n) face(n * spacing - pier / 4, 1.884, pier / 2, 2.192, -0.155, 0.31, brick, masonry);
        windowUnit(w, side ? 6 : u - 10, y + 0.788, side ? -u : 0, width,
          2.192, side, level === 1, 3 * level + i + side);
      }
      const trim = group('belt-' + level + '-' + side);
      face(n * spacing / 2, 0.02, n * spacing, 0.13, 0.045, 0.2, 0x8f4734, { ...trim, kind: 'brick' });
      if (level === 1) face(n * spacing / 2, 0.11, n * spacing, 0.126, 0.068, 0.286, 0xe1c5a0, trim);
    }
  }
  const pipe = group('drain');
  w.cyl(5.71, 7.59, 0.138, 0.077, 0.077, 15, 0x67574a, { ...pipe, kind: 'metal' });
  for (let i = 0; i < 8; i++) w.cyl(5.71, 0.53 + i * 1.9, 0.138, 0.099, 0.099, 0.11, iron, pipe);
}

function fireEscape(w) {
  const x = -2, width = 5.06;
  for (let floor = 1; floor <= 3; floor++) {
    const y = floor * 3.8 + 0.665;
    const g = group('fire-escape-' + floor);
    const bar = (u, v, z, a, b, c, rz = 0) =>
      w.box(x + u, y + v, z, a, b, c, iron, { ...g, kind: 'metal', rz });
    bar(0, 0, 1.14, width, 0.152, 0.106);
    bar(0, 0.985, 1.14, width, 0.073, 0.073);
    bar(0, 0.265, 1.14, width, 0.039, 0.039);
    w.box(x, y - 0.057, 0.55, width, 0.12, 1.11, 0x353d3d, { ...g, solid: true, kind: 'metal' });
    for (let i = 0; i <= 25; i++) bar(width * (i / 25 - 0.5), 0.51, 1.14, 0.037, 0.96, 0.037);
    for (const s of [-1, 1]) {
      const u = s * (width - 0.04) / 2;
      bar(u, 0.985, 0.57, 0.073, 0.073, 1.14);
      bar(u, 0.48, 0.42, 0.053, 0.96, 0.053);
      w.box(x + u, y - 0.405, 0.52, 0.082, 0.066, 1.34, iron, { ...g, rx: -0.635 });
    }
    if (floor === 3) break;
    const sign = floor % 2 ? 1 : -1;
    const angle = Math.atan2(3.8, 3.18) * sign;
    for (const z of [0.47, 0.976]) bar(0, 1.9, z, 5, 0.127, 0.068, angle);
    bar(0, 2.65, 0.976, 5, 0.054, 0.063, angle);
    for (let i = 1; i < 15; i++) {
      const u = sign * 3.18 * (i / 15 - 0.5), v = i * 3.8 / 15;
      bar(u, v, 0.716, 0.228, 0.05, 0.52);
      if (i % 3 === 0) bar(u, v + 0.364, 0.976, 0.042, 0.73, 0.042);
    }
  }
}

function roof(w) {
  const trim = group('cornice');
  for (const [y, h, out, color] of [[15.19, 0.21, 0.23, stone], [15.41, 0.25, 0.09, 0x8e6148], [15.61, 0.18, 0.4, stone]]) {
    w.box(-2, y, -6, 16 + out * 2, h, 12 + out * 2, color, { ...trim, kind: 'stone' });
  }
  for (let i = 0; i < 28; i++) w.box(-9.85 + i * 0.58, 15.43, 0.164, 0.263, 0.22, 0.25, 0xe2c7a0, trim);
  const tank = group('tank');
  for (const x of [0.64, 3.36]) for (const z of [-5.36, -2.64]) {
    w.box(x, 16.7, z, 0.16, 2.2, 0.16, iron, { ...tank, kind: 'metal' });
  }
  w.cyl(2, 19.33, -4, 1.79, 1.79, 3.5, 0x975e3e, { ...tank, kind: 'wood', texture: 'wood' });
  for (const y of [17.62, 18.25, 19.35, 20.58, 21.04]) w.cyl(2, y, -4, 1.815, 1.815, 0.089, iron, tank);
  w.cyl(2, 21.65, -4, 0.11, 2.07, 1.17, 0x4c5455, tank);
}

function shop(w) {
  const colors = [0xc95534, 0xdda742, 0x76956a, 0x4c9395, 0xd46438, 0xf3db99];
  for (const [index, x, z] of [[0, -7.46, -4.4], [1, -7.46, -7.8], [2, -3.14, -7.8]]) {
    const g = group('racks-' + index);
    w.box(x, 0.84, z, 2.94, 1.66, 0.57, 0x785740, { ...wood, ...g });
    for (let j = 0; j < 4; j++) {
      const y = 0.14 + 0.391 * j;
      w.box(x, y, z + 0.36, 2.98, 0.063, 0.6, 0xb48756, g);
      for (let i = 0; i < 7; i++) {
        const h = 0.224 + 0.046 * ((4 * i + j) % 3);
        w.box(x + 0.4 * (i - 3), y + h / 2 + 0.032, z + 0.443, 0.315, h, 0.23,
          colors[(i + 2 * j + index) % colors.length], g);
      }
    }
  }
  const counter = group('counter');
  w.box(-5.13, 0.49, -9.92, 6.85, 0.98, 0.87, jade, { ...wood, ...counter });
  w.box(-5.13, 1.02, -9.92, 6.97, 0.08, 0.98, stone, counter);
  const register = group('register');
  w.box(-4.96, 1.17, -9.89, 0.66, 0.22, 0.4, 0x2e3739, { ...register, kind: 'metal' });
  w.box(-4.96, 1.4, -9.98, 0.52, 0.29, 0.084, 0x464b4b, register);
  w.box(-4.96, 1.4, -9.93, 0.44, 0.208, 0.02, 0x71beb3, register);
  w.sign(-5.1, 2.28, -11.65, 4.75, 0.85, 'BREAKFAST   /   COFFEE', '#f7dfa4', '#244541',
    { kind: 'wood' });
  for (const x of [-7.6, -3.08]) for (const z of [-2.3, -7.1]) {
    const g = group('shop-light-' + x + '-' + z);
    w.cyl(x, 3.32, z, 0.021, 0.021, 0.52, iron, { ...g, kind: 'metal' });
    w.cyl(x, 3.04, z, 0.143, 0.355, 0.265, 0xb54b2f, g);
    w.cyl(x, 2.895, z, 0.286, 0.22, 0.045, 0xffe7aa, { ...g, unlit: true });
  }
  // A cabinet and a window seat are visible from the sidewalk.
  const ledge = group('ledge');
  w.box(4.3, 0.41, -0.68, 2.41, 0.81, 0.6, oak, { ...wood, ...ledge });
  w.box(4.3, 0.85, -0.68, 2.46, 0.08, 0.66, 0xe1bb82, ledge);
  for (const x of [3.63, 4.88]) {
    const g = group('pot-' + x);
    w.cyl(x, 1.055, -0.66, 0.226, 0.157, 0.33, 0xb55a3e, { ...g, kind: 'stone' });
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4;
      w.box(x + Math.cos(a) * 0.11, 1.39, -0.66 + Math.sin(a) * 0.11, 0.12, 0.5, 0.122,
        i % 2 ? 0x4f7843 : 0x7d9c4a, { ...g, rz: -0.73 * Math.cos(a), rx: 0.73 * Math.sin(a) });
    }
  }
}

function apartment(w) {
  for (const x of [-0.5, 2.5]) {
    const frame = group('doorframe-' + x);
    w.box(x, 6.697, -10.35, 0.24, 1.354, 2.7, plaster, { ...frame, ...slab });
    w.box(x, 5.985, -10.35, 0.31, 0.137, 2.7, oak, frame);
    for (const z of [-9.08, -11.62]) w.box(x, 4.87, z, 0.32, 2.14, 0.156, oak, { ...frame, ...wood, solid: z > -11 });
    w.sign(x < 0 ? -0.364 : 2.364, 6.31, -10.35, 0.587, 0.26, x < 0 ? '2A' : '2B',
      '#f2db99', '#2f4439', { ...frame, ry: x < 0 ? halfPi : -halfPi });
  }
  for (const z of [-7.88, -3.57]) {
    const light = group('pendant-' + z);
    w.cyl(-5.18, 7.05, z, 0.026, 0.026, 0.73, iron, { ...light, kind: 'metal' });
    w.cyl(-5.18, 6.625, z, 0.265, 0.493, 0.36, 0xdbb582, light);
    w.cyl(-5.18, 6.429, z, 0.434, 0.404, 0.045, 0xffefc3, { ...light, unlit: true });
  }
  const rug = group('rug');
  w.box(-5.13, 3.811, -4.15, 5.17, 0.02, 3.2, 0xa54b36, { ...rug, kind: 'cloth' });
  for (const z of [-5.51, -2.79]) w.box(-5.13, 3.827, z, 4.88, 0.012, 0.077, 0xdeb877, rug);
  const couch = group('couch');
  w.box(-5.13, 4.045, -5.46, 3.2, 0.49, 1.06, 0x366761, { ...couch, kind: 'cloth', solid: true });
  w.box(-5.13, 4.423, -5.9, 3.2, 0.73, 0.285, 0x3a7267, { ...couch, solid: true });
  for (const x of [-6.61, -3.65]) w.box(x, 4.28, -5.49, 0.246, 0.553, 1.01, 0x477e6a, couch);
  for (const x of [-6, -5.13, -4.26]) {
    w.box(x, 4.335, -5.33, 0.84, 0.16, 0.81, 0x568d76, couch);
    w.box(x, 4.644, -5.68, 0.82, 0.55, 0.217, 0x4c866e, { ...couch, rx: -0.15 });
  }
  for (const [x, z, height] of [[-5.13, -3.55, 0.455], [-7.7, -8.7, 0.83], [4.13, -4.5, 0.83]]) {
    const g = group('table-' + x);
    w.box(x, 3.8 + height, z, 1.76, 0.115, 0.924, 0xb9824c, { ...g, ...wood });
    for (const u of [-0.72, 0.72]) for (const v of [-0.333, 0.333]) {
      w.box(x + u, 3.8 + height / 2, z + v, 0.083, height, 0.083, oak, g);
    }
    w.box(x + 0.39, 3.89 + height, z, 0.29, 0.06, 0.397, 0xad432a, { kind: 'wood', ry: 0.26 });
  }
  const shelf = group('bookshelf');
  w.box(-9.4, 4.86, -4.7, 0.48, 2.12, 3.41, oak, { ...shelf, ...wood });
  for (let j = 0; j < 5; j++) {
    w.box(-9.09, 3.99 + 0.383 * j, -4.7, 0.293, 0.054, 3.4, 0x9c6540, shelf);
    for (let i = 0; i < 12; i++) {
      const h = 0.215 + 0.055 * ((i + j) % 3);
      w.box(-9.067, 4.017 + h / 2 + 0.383 * j, -6.21 + 0.268 * i, 0.224, h, 0.211,
        [0x41585d, 0x913a31, 0xbc8250, 0x597e67, 0xd9bb85][(i * 2 + j * 3) % 5], shelf);
    }
  }
}
