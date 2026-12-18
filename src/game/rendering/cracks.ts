import * as T from 'three/webgpu';
import type {Mark} from '../destruction/damage';
import type {ApartmentPart} from '../world/apartment';

// 共用一张透明纹理。各玻璃按落点旋转和缩放，读档无须另存随机状态。
function spiderweb() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 768;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(384, 384);
  let seed = 120;
  const random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  type Point = [number, number];
  function line(a: Point, b: Point, width: number) {
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.lineWidth = width + 1.7;
    ctx.strokeStyle = '#15354293';
    ctx.stroke();
    ctx.lineWidth = width;
    ctx.strokeStyle = '#ecffffef';
    ctx.stroke();
  }
  const count = 16;
  const rays = Array.from({length: count}, (_, i) => {
    const angle = (i + random() * .65) * 2 * Math.PI / count;
    const length = .6 + .4 * random();
    return [0, 15, 34, 67, 112, 174, 245, 329].map((r): Point => {
      const a = angle + random() * .12 - .06;
      const distance = r * length * (.9 + .2 * random());
      return [Math.cos(a) * distance, Math.sin(a) * distance];
    });
  });
  for (const [i, ray] of rays.entries()) {
    for (let j = 1; j < ray.length; j++) {
      const p = ray[j], q = rays[(i + 1) % count][j];
      line(ray[j - 1], p, 4.1 - j * .4);
      if (random() < 1.06 - .15 * j) {
        const mid: Point = [(p[0] + q[0]) * .47, (p[1] + q[1]) * .47];
        line(p, mid, 1.8);
        line(mid, q, 1.4);
      }
      if (j > 2 && j < 7 && random() < .42) {
        const a = Math.atan2(p[1], p[0]) + (random() < .5 ? -1 : 1) * (.34 + .54 * random());
        const r = 16 + random() * 54;
        line(p, [p[0] + r * Math.cos(a), p[1] + r * Math.sin(a)], 1.4);
      }
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function glassDamage(scene: T.Scene, parts: readonly ApartmentPart[]) {
  const panes = parts.filter(p => p.material === 'glass');
  const active = new Map<ApartmentPart, Mark>();
  const material = new T.MeshBasicMaterial({transparent:true, depthWrite:false, toneMapped:false});
  const mesh = new T.Mesh(new T.BufferGeometry(), material);
  mesh.name = '120 玻璃裂纹';
  mesh.visible = false;
  mesh.renderOrder = 3;
  scene.add(mesh);
  return function sync(marks: ReadonlyMap<string, Mark>, missing: ReadonlySet<string>) {
    let dirty = false;
    for (const p of panes) {
      const mark = missing.has(p.id) ? undefined : marks.get(p.id);
      if (active.get(p) === mark) continue;
      if (mark) active.set(p, mark);
      else active.delete(p);
      dirty = true;
    }
    if (!dirty) return;
    mesh.visible = active.size > 0;
    if (!mesh.visible) return;
    material.map ??= spiderweb();
    const positions: number[] = [], uv: number[] = [], indices: number[] = [];
    for (const [p, {point}] of active) {
      const size = [p.width, p.height, p.depth];
      const n = size.indexOf(Math.min(...size)), u = (n+1)%3, v = (n+2)%3;
      const angle = point[u]*13 + point[v]*19;
      const span = T.MathUtils.clamp(Math.min(size[u],size[v]) * 1.28, .52, 2.2);
      const c = Math.cos(angle)/span, s = Math.sin(angle)/span;
      // 两面分别朝外，透明橱窗不会重影。冰柜门图案比玻璃表面高 4 毫米。
      for (const side of [-1, 1]) {
        const start = positions.length / 3;
        for (const i of [-1, 1]) for (const j of [-1, 1]) {
          const vertex = [p.x, p.y, p.z];
          vertex[n] += side * (size[n]/2 + .006);
          vertex[u] += side * j * size[u]/2;
          vertex[v] += i * size[v]/2;
          positions.push(...vertex);
          const x = vertex[u]-point[u], y = vertex[v]-point[v];
          uv.push(.5 + x*c - y*s, .5 + x*s + y*c);
        }
        indices.push(start, start+1, start+2, start+2, start+1, start+3);
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    mesh.geometry.dispose();
    mesh.geometry = geometry;
  };
}
