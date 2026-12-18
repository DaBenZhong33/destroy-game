import * as T from 'three/webgpu';
import type { ApartmentPart } from '../world/apartment';

export function glassShards(scene: T.Scene) {
  // 单位三角形以重心为原点。每片用两条原始边构成的基矩阵恢复形状，翻转时仍绕重心旋转。
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([
    -1/3, -1/3, 0, 2/3, -1/3, 0, -1/3, 2/3, 0,
  ], 3));
  geometry.computeVertexNormals();
  const pool = Array.from({length: 480}, () => ({
    pos: new T.Vector3(), velocity: new T.Vector3(), spin: new T.Vector3(),
    basis: new T.Matrix4(), color: new T.Color(), age: 0, life: 0, rotation: new T.Vector3(),
    landed: -1, upper: false,
  }));
  const material = new T.MeshLambertMaterial({
    transparent: true, opacity: .74, side: T.DoubleSide, depthWrite: false, forceSinglePass: true,
  });
  const mesh = new T.InstancedMesh(geometry, material, pool.length);
  mesh.frustumCulled = false;
  mesh.name = '独立玻璃裂片';
  // 先声明实例颜色，空池首帧也编译带颜色属性的管线。
  mesh.setColorAt(0, pool[0].color);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
  mesh.count = 0;
  scene.add(mesh);
  const transform = new T.Object3D();
  const edge1 = new T.Vector3(), edge2 = new T.Vector3(), normal = new T.Vector3();
  const up = new T.Vector3(0,1,0), flat = new T.Quaternion();
  const glint = new T.Color(0xd7fcff), tint = new T.Color();
  const light = new T.Vector3(.36,.86,.36).normalize();
  let cursor = 0, count = 0;

  function split(part: ApartmentPart, point: [number, number, number]) {
    const size = [part.width, part.height, part.depth];
    const axis = size.indexOf(Math.min(...size)), u = (axis + 1) % 3, v = (axis + 2) % 3;
    const center = new T.Vector3(part.x, part.y, part.z);
    const hit = center.clone();
    for (const i of [u,v]) {
      const d = point[i] - center.getComponent(i);
      hit.setComponent(i, center.getComponent(i) + T.MathUtils.clamp(d, -size[i]/2, size[i]/2));
    }
    const side = point[axis] < center.getComponent(axis) ? -1 : 1;

    function triangle(a: T.Vector3, b: T.Vector3, c: T.Vector3) {
      edge1.subVectors(b, a);
      edge2.subVectors(c, a);
      const area = normal.crossVectors(edge1, edge2).length() / 2;
      if (area < 1e-9) return;
      const piece = pool[count < pool.length ? count++ : cursor++ % pool.length];
      piece.basis.makeBasis(edge1, edge2, normal.normalize());
      piece.pos.copy(a).add(b).add(c).multiplyScalar(1/3);
      const fine = 1 / (1 + area * 80);
      const kick = (.4 + fine * 1.7) / (1 + piece.pos.distanceTo(hit));
      piece.velocity.subVectors(piece.pos, hit).normalize().multiplyScalar((.55 + Math.random()) * kick);
      piece.velocity.setComponent(axis, side * (Math.random() * 1.9 - 1.3) * kick);
      piece.velocity.y += Math.random() * kick - .25;
      piece.spin.randomDirection().multiplyScalar(3 + (5 + Math.random() * 10) * fine);
      piece.rotation.setScalar(0);
      piece.color.setHex(part.color).lerp(glint, fine * .65).multiplyScalar(.54 + Math.random() * .55);
      piece.age = 0;
      piece.upper = piece.pos.y >= 3.95;
      piece.landed = -1;
      piece.life = 3 + Math.random() * 2;
    }
    // 沿窗框依次保留四角并插入错位端点。相邻辐射线共用折点，细片集中在击中处。
    const rays: T.Vector3[][] = [];
    for (let edge = 0; edge < 4; edge++) {
      const along = edge % 2 ? v : u, across = edge % 2 ? u : v;
      const steps = Math.min(6, Math.max(2, Math.ceil(size[along] / .4)));
      for (let i = 0; i < steps; i++) {
        const fraction = (i + (i ? (Math.random() - .5) * .72 : 0)) / steps;
        const end = center.clone()
          .setComponent(along, center.getComponent(along) + (edge < 2 ? 1 : -1) * (fraction - .5) * size[along])
          .setComponent(across, center.getComponent(across) + (edge === 0 || edge === 3 ? -.5 : .5) * size[across]);
        rays.push([hit.clone().lerp(end, .08 + Math.random() * .14),
          hit.clone().lerp(end, .39 + Math.random() * .31), end]);
      }
    }
    for (let i = 0; i < rays.length; i++) {
      const a = rays[i], b = rays[(i+1) % rays.length];
      triangle(hit, a[0], b[0]);
      for (let j = 0; j < 2; j++) {
        if (a[j].distanceToSquared(b[j+1]) < b[j].distanceToSquared(a[j+1])) {
          triangle(a[j], a[j+1], b[j+1]);
          triangle(a[j], b[j+1], b[j]);
        } else {
          triangle(a[j], a[j+1], b[j]);
          triangle(a[j+1], b[j+1], b[j]);
        }
      }
    }
  }

  function tick(dt: number) {
    if (!count) return;
    let changed = false;
    for (let i = 0; i < count; i++) {
      const p = pool[i];
      p.age += dt;
      if (p.age >= p.life) {
        pool[i] = pool[--count];
        pool[count] = p;
        if (i < count) {
          mesh.getMatrixAt(count,transform.matrix);
          mesh.getColorAt(count,tint);
          mesh.setMatrixAt(i,transform.matrix);
          mesh.setColorAt(i,tint);
          changed = true;
        }
        i--;
        continue;
      }
      if (p.landed >= 0 && p.age - p.landed - dt > .12 && p.life - p.age > .5) continue;
      if (p.landed < 0) {
        p.velocity.y -= 9.81 * dt;
        p.pos.addScaledVector(p.velocity, dt);
        p.rotation.addScaledVector(p.spin, dt);
        // 二层向窗外飞的碎片继续落向街道，不停在楼板延长线上。
        const {x,y,z} = p.pos;
        const inside = x >= -22.65 && x <= -7.65 && z >= 7.7 && z <= 19.7;
        if (y < 3.95 && !inside) p.upper = false;
        const floor = p.upper && inside ? 3.95 : .15;
        if (y <= floor + .004 && p.velocity.y < 0) {
          p.pos.y = floor + .004 + Math.random() * .003;
          p.landed = p.age;
        }
      }
      if (p.landed >= 0) {
        normal.setFromMatrixColumn(p.basis,2);
        flat.setFromUnitVectors(normal,up);
        transform.quaternion.setFromAxisAngle(up,p.rotation.y).multiply(flat);
      } else transform.rotation.set(p.rotation.x,p.rotation.y,p.rotation.z);
      transform.position.copy(p.pos);
      transform.scale.setScalar(Math.min(1,(p.life - p.age) * 2));
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix.multiply(p.basis));
      normal.setFromMatrixColumn(transform.matrix,2);
      const flash = p.landed < 0 ? Math.pow(Math.abs(normal.dot(light)),24)
        : Math.max(0,1 - (p.age - p.landed) / .12);
      mesh.setColorAt(i, tint.copy(p.color).lerp(glint,flash).multiplyScalar(1 + flash));
      changed = true;
    }
    mesh.count = count;
    if (changed) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  }
  function reset() {
    mesh.count = cursor = count = 0;
  }
  return { split, tick, reset };
}
