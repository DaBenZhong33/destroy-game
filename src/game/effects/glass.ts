import * as T from 'three/webgpu';
import type { ApartmentPart } from '../world/apartment';

export function glassShards(scene: T.Scene) {
  // 单位三角形以重心为原点。每片用两条原始边构成的基矩阵恢复形状，翻转时仍绕重心旋转。
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([
    -1/3, -1/3, 0, 2/3, -1/3, 0, -1/3, 2/3, 0,
  ], 3));
  geometry.computeVertexNormals();
  const pool = Array.from({length: 320}, () => ({
    pos: new T.Vector3(), velocity: new T.Vector3(), spin: new T.Vector3(),
    basis: new T.Matrix4(), color: new T.Color(), age: 0, life: 0, rotation: new T.Vector3(),
  }));
  const material = new T.MeshLambertMaterial({
    transparent: true, opacity: .74, side: T.DoubleSide, depthWrite: false, forceSinglePass: true,
  });
  const mesh = new T.InstancedMesh(geometry, material, pool.length);
  mesh.frustumCulled = false;
  mesh.name = '独立玻璃裂片';
  // 先声明实例颜色，空池首帧也编译带颜色属性的管线。
  mesh.setColorAt(0, pool[0].color);
  mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
  mesh.count = 0;
  scene.add(mesh);
  const transform = new T.Object3D();
  const edge1 = new T.Vector3(), edge2 = new T.Vector3(), normal = new T.Vector3();
  let cursor = 0;

  function split(part: ApartmentPart, point: [number, number, number]) {
    const size = [part.width, part.height, part.depth];
    const axis = size.indexOf(Math.min(...size)), u = (axis + 1) % 3, v = (axis + 2) % 3;
    const center = new T.Vector3(part.x, part.y, part.z);
    const hit = new T.Vector3(...point);
    const side = point[axis] < center.getComponent(axis) ? -1 : 1;
    const cols = Math.min(8, Math.ceil(size[u] / .32)), rows = Math.min(8, Math.ceil(size[v] / .32));
    const offset = (i: number, n: number) => (i + (i && i !== n ? (Math.random() - .5) * .65 : 0)) / n - .5;
    const grid: T.Vector3[] = [];

    function triangle(a: T.Vector3, b: T.Vector3, c: T.Vector3) {
      const piece = pool[cursor++ % pool.length];
      edge1.subVectors(b, a);
      edge2.subVectors(c, a);
      piece.basis.makeBasis(edge1, edge2, normal.crossVectors(edge1, edge2).normalize());
      piece.pos.copy(a).add(b).add(c).multiplyScalar(1/3);
      const kick = 1 / (1 + piece.pos.distanceTo(hit));
      piece.velocity.subVectors(piece.pos, hit).multiplyScalar(kick * 2);
      piece.velocity.setComponent(axis, side * (Math.random() * 4 - 1.3) * kick);
      piece.velocity.y += Math.random() * 1.3 - .35;
      piece.spin.randomDirection().multiplyScalar(4 + Math.random() * 13);
      piece.rotation.setScalar(0);
      piece.color.setHex(Math.random() < .15 ? 0xecffff : 0x99d7e6).multiplyScalar(.48 + Math.random());
      piece.age = 0;
      piece.life = 1.2 + Math.random() * .9;
    }
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const d = center.clone()
        .setComponent(u, center.getComponent(u) + size[u] * offset(i, cols))
        .setComponent(v, center.getComponent(v) + size[v] * offset(j, rows));
      const k = grid.push(d) - 1;
      if (!i || !j) continue;
      const a = grid[k - cols - 2], b = grid[k - cols - 1], c = grid[k - 1];
      if (Math.random() > .5) {
        triangle(a, b, d);
        triangle(a, d, c);
      } else {
        triangle(a, b, c);
        triangle(c, b, d);
      }
    }
  }

  function tick(dt: number) {
    let n = 0;
    for (const p of pool) {
      if (p.age >= p.life) continue;
      p.age += dt;
      p.velocity.y -= 9.81 * dt;
      p.pos.addScaledVector(p.velocity, dt);
      if (p.pos.y < .18 && p.velocity.y < 0) {
        p.pos.y = .18;
        p.velocity.multiplyScalar(.34);
        p.velocity.y *= -1;
        p.spin.multiplyScalar(.6);
      }
      p.rotation.addScaledVector(p.spin, dt);
      transform.rotation.set(p.rotation.x, p.rotation.y, p.rotation.z);
      transform.position.copy(p.pos);
      transform.scale.setScalar(T.MathUtils.clamp((p.life - p.age) * 3, .001, 1));
      transform.updateMatrix();
      mesh.setMatrixAt(n, transform.matrix.multiply(p.basis));
      mesh.setColorAt(n++, p.color);
    }
    mesh.count = n;
    if (n) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }
  function reset() {
    for (const piece of pool) piece.life = 0;
    mesh.count = cursor = 0;
  }
  return { split, tick, reset };
}
