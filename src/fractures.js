import * as T from 'three';

const TAU = Math.PI * 2;
const MAX_MARKS = 48;
const radii = { stone: .76, brick: .71, glass: 1.05, wood: .65, metal: .38, cloth: .48 };
const clamp = n => Math.min(1, Math.max(0, n));
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const polar = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];

// Clip the projected triangles, not the world AABB. A mark on the edge of
// a rotated pane, cylinder cap or sloped awning cannot float beyond its face.
function clip(points, axis, limit) {
  const out = [];
  let a = points.at(-1);
  for (const b of points) {
    const inA = a[axis] * limit <= 1, inB = b[axis] * limit <= 1;
    if (inA !== inB) out.push(mix(a, b, (limit - a[axis]) / (b[axis] - a[axis])));
    if (inB) out.push(b);
    a = b;
  }
  return out;
}

function project({ part, point, normal }, radius) {
  const { matrix, geometry } = part;
  const axes = [0, 1, 2].map(i => new T.Vector3().setFromMatrixColumn(matrix, i)
    .projectOnPlane(normal));
  const u = axes.sort((a, b) => b.lengthSq() - a.lengthSq())[0].normalize();
  const v = new T.Vector3().crossVectors(normal, u).normalize();
  const pos = geometry.attributes.position, index = geometry.index;
  const vertices = [];
  for (let i = 0; i < pos.count; i++) {
    const p = new T.Vector3().fromBufferAttribute(pos, i).applyMatrix4(matrix).sub(point);
    vertices.push(Math.abs(p.dot(normal)) < .0001 ? [p.dot(u) / radius, p.dot(v) / radius] : null);
  }
  const coords = [], uv = [];
  const count = index?.count ?? pos.count;
  for (let i = 0; i < count; i += 3) {
    let tri = [0, 1, 2].map(j => vertices[index ? index.getX(i + j) : i + j]);
    if (tri.includes(null)) continue;
    for (const axis of [0, 1]) {
      tri = clip(clip(tri, axis, -1), axis, 1);
    }
    for (let j = 2; j < tri.length; j++) {
      for (const [x, y] of [tri[0], tri[j - 1], tri[j]]) {
        coords.push(x * radius, y * radius, 0);
        uv.push((x + 1) / 2, (y + 1) / 2);
      }
    }
  }
  if (!coords.length) return null;
  const patch = new T.BufferGeometry();
  patch.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  patch.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  const basis = new T.Matrix4().makeBasis(u, v, normal);
  basis.setPosition(point.clone().addScaledVector(normal, .0014));
  patch.applyMatrix4(basis);
  return patch;
}

function fill(ctx, points, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
  ctx.closePath();
  ctx.fill();
}

function line(ctx, path, width, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(...path[0]);
  for (let i = 1; i < path.length; i++) ctx.lineTo(...path[i]);
  ctx.stroke();
}

// Draw only a prefix of the same seeded path on each impact. Never discard
// random samples early: doing so would move every subsequent branch.
function seam(ctx, path, growth, width, dark, light) {
  const steps = clamp(growth) * (path.length - 1);
  if (!steps) return;
  const n = Math.floor(steps), visible = path.slice(0, n + 1);
  if (steps > n) visible.push(mix(path[n], path[n + 1], steps - n));
  ctx.save();
  ctx.translate(width * .44, width * .67);
  line(ctx, visible, width * .83, light);
  ctx.restore();
  line(ctx, visible, width, dark);
  if (width > 1.9) line(ctx, visible.slice(0, Math.ceil(visible.length * .5)), width * 1.51, dark);
}

function stone(ctx, rand, power, brick) {
  const angle = TAU * rand(), growth = .19 + power * .98;
  const dark = brick ? '#361911' : '#292423';
  const highlight = brick ? '#ffbf91bd' : '#fff0d8bc';
  for (let i = 0; i < 9; i++) {
    const a = angle + (i + rand() * .71) * TAU / 9;
    const length = 87 + rand() * 79;
    const main = [[0, 0]];
    const start = i % 2 ? rand() * .52 : 0;
    const advance = (growth - start) / (1.1 - start);
    for (let k = 1; k <= 14; k++) {
      const t = k / 14;
      const offset = Math.sin(t * 9 + i) * 7 + (rand() - .5) * 15;
      const [x, y] = polar(a, length * t);
      main.push([x - Math.sin(a) * offset, y + Math.cos(a) * offset]);
    }
    const width = 1.35 + rand() * 1.22 + power * 1.85;
    seam(ctx, main, advance, width, dark, highlight);
    for (const j of [3, 6, 9]) {
      const branch = [main[j]];
      let bearing = a + (rand() < .5 ? 1 : -1) * (.4 + rand() * .88);
      for (let k = 0; k < 5; k++) {
        bearing += (rand() - .5) * 1.38;
        const [dx, dy] = polar(bearing, 4 + rand() * 8);
        const [x, y] = branch[k];
        branch.push([x + dx, y + dy]);
      }
      seam(ctx, branch, (advance - j / 14) * 3.5, width * .49, dark, highlight);
    }
  }
  const size = 11 + 27 * power;
  const rim = Array.from({ length: 19 }, (_, i) => polar(i * TAU / 19, size * (.7 + rand() * .62)));
  const pit = rim.map(([x, y]) => [x * .72 + 1, y * .66 + 2]);
  fill(ctx, rim, dark);
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length;
    const face = [rim[i], rim[j], pit[j], pit[i]];
    const lit = rim[i][1] - rim[i][0] > 0;
    fill(ctx, face, lit ? highlight : brick ? '#763f2e' : '#777067');
    fill(ctx, [rim[i], rim[j], pit[i]], rand() > .5 ? '#fff6df38' : '#100a0a52');
  }
  for (let i = 0; i < 88; i++) {
    const [x, y] = polar(rand() * TAU, size * (.15 + Math.pow(rand(), 2) * 2.47));
    const r = (.5 + rand() * 3.4) * (.6 + power);
    fill(ctx, [[x - r, y], [x + r * .74, y - r], [x + r, y + r * .67]],
      rand() < .51 ? '#1c100c99' : highlight);
  }
}

function glass(ctx, rand, power) {
  const rays = [], n = 15, base = rand() * TAU;
  const glint = '#e2fdff', shadow = '#15333fc7';
  for (let i = 0; i < n; i++) {
    const angle = base + (i + .82 * rand()) * TAU / n;
    const path = [[0, 0]];
    for (const r of [11, 24, 43, 65, 91, 126, 166]) {
      path.push(polar(angle + (rand() - .5) * .17, r * (.78 + rand() * .25)));
    }
    const reach = (.4 + power * .71) * (.8 + .26 * rand());
    rays.push({ path, reach });
    seam(ctx, path, reach, 1.34 + rand() + power * .72, shadow, glint);
  }
  for (let i = 0; i < n; i++) {
    const { path, reach } = rays[i], next = rays[(i + 1) % n];
    for (let k = 1; k <= 5; k++) {
      const p = path[k], q = next.path[k];
      const mid = mix(mix(p, q, .3 + rand() * .45), [0, 0], rand() * .21);
      if (rand() > .09 * k) {
        const t = (Math.min(reach, next.reach) * 7 - k) * 1.7;
        seam(ctx, [p, mid, q], t, 1.1 + power * .85, shadow, glint);
        if (k <= 2 && t > .98) fill(ctx, [p, mid, q, next.path[k - 1]], '#d8f5ff6e');
      }
    }
  }
  for (let i = 0; i < 54; i++) {
    const p = polar(rand() * TAU, (4 + power * 30) * rand());
    const q = polar(rand() * TAU, (4 + power * 17) * rand());
    line(ctx, [p, q], .7 + rand(), '#f4ffffbd');
  }
}

function split(ctx, rand, power, cloth) {
  ctx.rotate(cloth ? rand() * TAU : (rand() - .5) * .15);
  const n = 22, edge = [], inner = [];
  for (let i = 0; i <= n; i++) {
    const x = (i / n - .5) * (70 + 207 * power);
    const y = Math.sin(i * .71) * (cloth ? 8 : 2.4) + (rand() - .5) * 6;
    const gap = Math.sin(i * Math.PI / n) * (4 + power * 19) * (.49 + rand() * .8);
    edge.push([x, y - gap]);
    inner.push([x, y + gap * .7]);
    for (const sign of [-1, 1]) {
      const s = y + sign * gap;
      const dx = cloth ? (rand() - .5) * 22 : (rand() - .5) * 82;
      const dy = sign * (cloth ? 5 + rand() * 22 : rand() * 9);
      const color = cloth ? '#e5dbbdcf' : '#e6aa69de';
      line(ctx, [[x, s], [x + dx, s + dy]], .82 + rand() * 1.75, color);
    }
  }
  fill(ctx, edge.concat(inner.slice().reverse()), cloth ? '#19191eea' : '#351e11f2');
  line(ctx, edge, 2 + power * 2, cloth ? '#18131999' : '#75412a');
  line(ctx, inner, 1.8 + power * 1.5, cloth ? '#f4ebceea' : '#ebbd82');
  if (!cloth) {
    for (let i = 0; i < 17; i++) {
      const p = edge[2 + Math.floor(rand() * 18)];
      const r = (rand() - .5) * 109;
      fill(ctx, [p, [p[0] + r, p[1] + rand() * 8], [p[0], p[1] + 4]], '#c38147bf');
    }
  }
}

function metal(ctx, rand, power) {
  ctx.rotate(rand() * TAU);
  const r = 37 + power * 62;
  ctx.scale(1, .62 + rand() * .24);
  const shade = ctx.createRadialGradient(-r * .19, -r * .11, 0, 0, 0, r);
  for (const [t, color] of [[0, '#0d1213dc'], [.47, '#20252da3'], [.78, '#dcebf482'], [1, '#f1fbff00']]) {
    shade.addColorStop(t, color);
  }
  ctx.fillStyle = shade;
  ctx.fillRect(-r, -r, 2 * r, 2 * r);
  for (let i = 0; i < 17; i++) {
    const y = (rand() - .5) * r * 1.27, x = (rand() - .5) * r;
    const length = (.34 + rand() * 1.21) * r, slant = (rand() - .5) * r * .72;
    const p = [x - length / 2, y], q = [x + length / 2, y + slant];
    seam(ctx, [p, [x, y + slant * .5 - 1.5], q], 1, 1 + rand() * 2, '#131a24c4', '#ecf7ffdf');
  }
}

function paint(mark, power) {
  const { ctx, kind, mesh } = mark;
  let seed = mark.seed;
  const rand = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  ctx.save();
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.scale(ctx.canvas.width / 384, ctx.canvas.height / 384);
  ctx.translate(192, 192);
  ctx.lineJoin = 'bevel';
  if (kind === 'glass') glass(ctx, rand, power);
  else if (kind === 'metal') metal(ctx, rand, power);
  else if (kind === 'wood' || kind === 'cloth') split(ctx, rand, power, kind === 'cloth');
  else stone(ctx, rand, power, kind === 'brick');
  ctx.restore();
  mesh.material.map.needsUpdate = true;
  mark.power = power;
}

export function createFractures(scene) {
  const marks = new Set();
  function discard(m) {
    marks.delete(m);
    scene.remove(m.mesh);
    m.mesh.geometry.dispose();
    m.mesh.material.map.dispose();
    m.mesh.material.dispose();
    m.ctx.canvas.width = m.ctx.canvas.height = 1;
  }
  function mark(hit, ratio) {
    const { part, point, normal } = hit;
    const kind = part.group.kind;
    const radius = radii[kind] ?? radii.stone;
    const power = clamp(ratio);
    for (const m of marks) {
      if (m.part !== part || m.normal.dot(normal) < .9999 ||
          m.point.distanceToSquared(point) > (radius * .16) ** 2) continue;
      if (power > m.power) paint(m, power);
      marks.delete(m);
      marks.add(m);
      return;
    }
    const geometry = project(hit, radius);
    if (!geometry) return;
    if (marks.size >= MAX_MARKS) discard(marks.values().next().value);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = radius > .6 ? 384 : 256;
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    const material = new T.MeshBasicMaterial({
      map, transparent: true, depthWrite: false, alphaTest: .012, side: T.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    });
    material.forceSinglePass = true;
    const mesh = new T.Mesh(geometry, material);
    mesh.renderOrder = 3;
    const seed = Math.round(point.x * 9839) ^ Math.round(point.y * 14591) ^ Math.round(point.z * 31337);
    const m = { part, point: point.clone(), normal: normal.clone(), kind, mesh, seed, ctx: canvas.getContext('2d') };
    paint(m, power);
    marks.add(m);
    scene.add(mesh);
  }
  return {
    mark,
    remove(group) { for (const m of marks) if (m.part.group === group) discard(m); },
    reset() { for (const m of marks) discard(m); },
    get count() { return marks.size; }
  };
}
