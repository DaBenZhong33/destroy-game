import * as T from 'three/webgpu';
import type { ApartmentPart } from '../world/apartment';

type Material = ApartmentPart['material'];
type Point = [number, number, number];

function pattern(material: Material | 'dust') {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  let seed = 129;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  ctx.translate(128, 128);
  const glass = material === 'glass';
  const scratch = material === 'metal' || material === 'fabric' || material === 'wood';
  const dust = material === 'dust';
  const radius = dust ? 122 : 63;
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  gradient.addColorStop(0, dust ? '#fff' : glass ? '#e6fbffee' : '#281d16d9');
  gradient.addColorStop(1, dust ? '#ffffff00' : '#241b1200');
  ctx.fillStyle = gradient;
  ctx.fillRect(-128, -128, 256, 256);
  if (!dust) {
    const rays = glass ? 15 : 9;
    for (let i = 0; i < rays; i++) {
      const a = scratch ? 0.48 + (i % 2) * Math.PI + rand() * 0.22 : (i + rand() * 0.7) * 2 * Math.PI / rays;
      const length = 58 + rand() * 59;
      const start = scratch ? rand() * 42 - 21 : 0;
      ctx.beginPath();
      ctx.moveTo(0, start);
      for (let j = 1; j <= 6; j++) {
        const r = length * j / 6;
        const angle = a + (rand() - 0.5) * (scratch ? 0.063 : 0.24);
        const x = Math.cos(angle) * r, y = start + Math.sin(angle) * r;
        ctx.lineTo(x, y);
        if (!scratch && j === 3) {
          ctx.lineTo(x + 22 * Math.cos(a + 0.86), y + 22 * Math.sin(a + 0.86));
          ctx.moveTo(x, y);
        }
      }
      ctx.lineWidth = 1.2 + rand() * 2.4;
      ctx.strokeStyle = glass ? '#def5ffff' : i % 4 === 1 ? '#f2e3c8bb' : '#251e19db';
      ctx.stroke();
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function nearest(part: ApartmentPart, point: Point) {
  const center = [part.x, part.y, part.z], half = [part.width / 2, part.height / 2, part.depth / 2];
  const distances = center.map((n, i) => Math.abs(Math.abs(point[i] - n) - half[i]));
  const axis = distances.indexOf(Math.min(...distances));
  const sign = point[axis] < center[axis] ? -1 : 1;
  return { axis, sign, center, half };
}

function mote() {
  return { pos: new T.Vector3(), speed: new T.Vector3(), life: 0, age: 0, size: 0, color: new T.Color(), flat: false };
}

export function createImpacts(scene: T.Scene) {
  const marks = new Map<string, T.Mesh>();
  const styles = new Map<Material, T.MeshBasicMaterial>();
  const chips = Array.from({ length: 96 }, mote);
  const debris = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshLambertMaterial({flatShading: true}), chips.length);
  debris.name = '局部碎屑';
  debris.frustumCulled = false;
  debris.count = 0;
  scene.add(debris);
  const cloud = pattern('dust');
  const dust = Array.from({ length: 16 }, () => {
    const sprite = new T.Sprite(new T.SpriteMaterial({ map: cloud, transparent: true, depthWrite: false }));
    sprite.name = '撞击扬尘';
    sprite.visible = false;
    scene.add(sprite);
    return { ...mote(), sprite };
  });
  const helper = new T.Object3D();
  let chipIndex = 0, dustIndex = 0;

  function clear(id: string) {
    const prior = marks.get(id);
    if (!prior) return;
    scene.remove(prior);
    prior.geometry.dispose();
    marks.delete(id);
  }

  function mark(part: ApartmentPart, point: Point, amount: number) {
    clear(part.id);
    if (!(amount > 0)) return;
    const { axis, sign, center, half } = nearest(part, point);
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    const radius = (part.material === 'glass' ? 0.63 : 0.41) * (0.32 + Math.min(1, amount));
    const xyz = [], uv = [];
    // 裁取对应纹理区间，命中棱边时只在本面留痕，不跨到旁边的门洞。
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const position = [...center];
      position[axis] += sign * (half[axis] + 0.006);
      position[u] = T.MathUtils.clamp(point[u] + a * radius, center[u] - half[u], center[u] + half[u]);
      position[v] = T.MathUtils.clamp(point[v] + b * radius, center[v] - half[v], center[v] + half[v]);
      xyz.push(...position);
      uv.push(0.5 + (position[u] - point[u]) / (2 * radius), 0.5 + (position[v] - point[v]) / (2 * radius));
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geometry.setIndex(sign > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
    geometry.computeVertexNormals();
    let material = styles.get(part.material);
    if (!material) {
      material = new T.MeshBasicMaterial({ map: pattern(part.material), transparent: true, depthWrite: false });
      styles.set(part.material, material);
    }
    const decal = new T.Mesh(geometry, material);
    decal.name = '表面损伤：' + part.id;
    marks.set(part.id, decal);
    scene.add(decal);
  }

  function burst(part: ApartmentPart, point: Point) {
    const { axis, sign } = nearest(part, point);
    const flat = ['glass', 'wood', 'metal', 'fabric'].includes(part.material);
    const tint = part.material === 'glass' ? 0xbce6f5 : part.color;
    for (let i = 0; i < (flat ? 11 : 16); i++) {
      const chip = chips[chipIndex++ % chips.length];
      chip.pos.set(...point);
      chip.speed.set((Math.random() - 0.5) * 2.8, Math.random() * 2.8, (Math.random() - 0.5) * 2.8);
      chip.speed.setComponent(axis, sign * (0.28 + Math.random() * 1.45));
      chip.age = 0;
      chip.life = 0.34 + Math.random() * 0.53;
      chip.size = 0.023 + Math.random() * 0.068;
      chip.color.setHex(tint).multiplyScalar(0.67 + Math.random() * 0.71);
      chip.flat = flat;
    }
    for (let i = 0; i < (flat ? 2 : 5); i++) {
      const puff = dust[dustIndex++ % dust.length];
      puff.pos.set(...point);
      puff.speed.set((Math.random() - 0.5) * 1.12, 0.12 + Math.random() * 0.71, (Math.random() - 0.5) * 1.12);
      puff.speed.setComponent(axis, sign * (0.13 + Math.random() * 0.45));
      puff.age = 0;
      puff.life = 0.53 + Math.random() * 0.62;
      puff.size = flat ? 0.52 : 1.19;
      puff.sprite.material.color.setHex(tint).lerp(new T.Color(0xe7ddce), 0.56);
    }
  }

  function tick(dt: number) {
    let count = 0;
    for (const chip of chips) {
      if (chip.age >= chip.life) continue;
      chip.age += dt;
      if (chip.age >= chip.life) continue;
      chip.speed.y -= 8.1 * dt;
      chip.pos.addScaledVector(chip.speed, dt);
      helper.position.copy(chip.pos);
      helper.rotation.set(chip.age * 9, chip.age * 11 + count, chip.age * 7);
      const size = chip.size * Math.min(1, (chip.life - chip.age) * 6);
      helper.scale.set(size, size * 0.68, size * (chip.flat ? 0.16 : 0.72));
      helper.updateMatrix();
      debris.setMatrixAt(count, helper.matrix);
      debris.setColorAt(count++, chip.color);
    }
    debris.count = count;
    if (count) {
      debris.instanceMatrix.needsUpdate = true;
      debris.instanceColor!.needsUpdate = true;
    }
    for (const puff of dust) {
      const sprite = puff.sprite;
      if (puff.age >= puff.life) continue;
      puff.age += dt;
      sprite.visible = puff.age < puff.life;
      if (!sprite.visible) continue;
      sprite.position.copy(puff.pos.addScaledVector(puff.speed, dt));
      sprite.scale.setScalar(puff.size * (0.21 + puff.age / puff.life));
      sprite.material.opacity = 0.51 * (1 - puff.age / puff.life);
    }
  }

  function reset() {
    for (const id of marks.keys()) clear(id);
    for (const chip of chips) chip.life = 0;
    for (const puff of dust) {
      puff.sprite.visible = false;
      puff.life = 0;
    }
    debris.count = chipIndex = dustIndex = 0;
  }
  return { mark, clear, burst, tick, reset };
}
