import * as T from 'three/webgpu';
import type { ApartmentPart } from '../world/apartment';
import { glassShards } from './glass';
import { impulseAudio } from './impulseAudio';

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
  for (let i = 0; i < (dust ? 47 : 1); i++) {
    const angle = rand() * Math.PI * 2;
    const r = dust ? Math.sqrt(rand()) * 76 : 0;
    const x = Math.cos(angle) * r, y = Math.sin(angle) * r;
    const radius = dust ? 22 + rand() * 35 : glass ? 9 : 63;
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, dust ? '#ffffff82' : glass ? '#e6fbff96' : '#281d16d9');
    gradient.addColorStop(1, dust || glass ? '#ffffff00' : '#241b1200');
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  if (!dust) {
    const rays = glass ? 6 : 9;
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
      ctx.lineWidth = glass ? .8 : 1.2 + rand() * 2.4;
      ctx.strokeStyle = glass ? (i % 2 ? '#def5ffbe' : '#1849539a') : i % 4 === 1 ? '#f2e3c8bb' : '#251e19db';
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

export function createImpacts(scene: T.Scene) {
  const sound = impulseAudio();
  const shards = glassShards(scene);
  const marks = new Map<string, T.Mesh>();
  const styles = new Map<Material, T.MeshBasicMaterial>();
  const chips = Array.from({length: 384}, () => ({
    pos: new T.Vector3(), speed: new T.Vector3(), life: 0, age: 0, size: 0,
    color: new T.Color(), flat: false, angle: 0, spin: 0,
  }));
  const stone = new T.DodecahedronGeometry(1);
  const vertex = stone.getAttribute('position');
  for (let i = 0; i < vertex.count; i++) {
    const x = vertex.getX(i), y = vertex.getY(i), z = vertex.getZ(i);
    const s = .81 + .26 * Math.sin(x * 11 + y * 5 + z * 7);
    vertex.setXYZ(i, x * s, y * s, z * s);
  }
  stone.computeVertexNormals();
  const debris = new T.InstancedMesh(stone, new T.MeshLambertMaterial({flatShading: true}), chips.length);
  debris.name = '局部碎屑';
  debris.frustumCulled = false;
  debris.setColorAt(0, chips[0].color);
  debris.instanceColor!.setUsage(T.DynamicDrawUsage);
  debris.count = 0;
  scene.add(debris);
  const cloud = pattern('dust');
  const pale = new T.Color(0xe7ddce);
  const dust = Array.from({ length: 40 }, () => {
    const sprite = new T.Sprite(new T.SpriteMaterial({ map: cloud, transparent: true, depthWrite: false }));
    sprite.name = '撞击扬尘';
    sprite.visible = false;
    scene.add(sprite);
    return { sprite, speed: new T.Vector3(), age: 0, life: 0, size: 0, roll: 0, density: 0 };
  });
  const helper = new T.Object3D();
  let chipIndex = 0, dustIndex = 0;
  const sources = Array.from({length: 12}, () => ({point: new T.Vector3(), life: 0}));
  let nextSource = 0, vibration = 0, phase = 0;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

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

  function scatter(part: ApartmentPart, point: Point, strength: number, ground: boolean) {
    const { axis, sign } = nearest(part, point);
    const flat = ['glass', 'wood', 'metal', 'fabric'].includes(part.material);
    const tint = part.material === 'glass' ? 0xbce6f5 : part.color;
    const count = Math.ceil((flat ? 12 : ground ? 16 : 35) * strength);
    for (let i = 0; i < count; i++) {
      const chip = chips[chipIndex++ % chips.length];
      chip.pos.set(...point);
      chip.speed.set((Math.random() - .5) * 6, Math.random() * 4, (Math.random() - .5) * 6);
      if (!ground) chip.speed.setComponent(axis, sign * (.43 + Math.random() * 3.1));
      chip.speed.multiplyScalar(strength);
      chip.age = 0;
      chip.life = 2 + Math.random() * 4;
      chip.size = .032 + Math.random() * .12 * strength;
      chip.angle = Math.random() * 6;
      chip.spin = 7 + Math.random() * 18;
      chip.color.setHex(tint).multiplyScalar(0.67 + Math.random() * 0.71);
      chip.flat = flat;
    }
  }

  function burst(part: ApartmentPart, point: Point) {
    if (part.material === 'glass') shards.split(part, point);
    else scatter(part, point, 1, false);
    vibration = Math.max(vibration, part.material === 'glass' ? .002 : .005);
    sound.play(part.material, .78, false);
  }

  function impact(part: ApartmentPart, point: Point, speed: number) {
    if (!(speed > 1.5)) return;
    const strength = Math.min(1, speed / 9);
    const masonry = part.material === 'brick' || part.material === 'concrete';
    vibration = Math.max(vibration, strength * (masonry ? .013 : .003));
    sound.play(part.material, strength, true);
    if (!masonry) return;

    // 同一落点附近的多次接触只产生一组尘源，防止楼板碎裂时立刻覆盖整个视野。
    const [x, y, z] = point;
    for (const source of sources) {
      const p = source.point;
      if (source.life > 0 && (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2 < 2.25) return;
    }
    const source = sources[nextSource % sources.length];
    if (source.life > 0) return;
    nextSource++;
    source.point.set(x, y, z);
    source.life = .22;
    scatter(part, point, strength, true);
    const count = Math.ceil(4 * strength);
    for (let i = 0; i < count; i++) {
      const puff = dust[dustIndex++ % dust.length];
      const heading = (i + Math.random()) / count * Math.PI * 2;
      const drift = (1.9 + Math.random() * 2.7) * strength;
      puff.sprite.position.set(x, Math.max(.16, y), z);
      puff.speed.set(Math.cos(heading) * drift, Math.random() * .64, Math.sin(heading) * drift);
      puff.age = 0;
      puff.life = .88 + strength * (.68 + Math.random() * .66);
      puff.size = .8 + strength * (1.75 + Math.random());
      puff.density = .28 + strength * .3;
      puff.roll = (Math.random() - .5) * 3;
      puff.sprite.material.rotation = heading;
      puff.sprite.material.color.setHex(part.color).lerp(pale, .66);
    }
  }

  function tick(dt: number) {
    phase += dt;
    vibration *= Math.exp(-10 * dt);
    for (const source of sources) source.life -= dt;
    shards.tick(dt);
    let count = 0;
    for (const chip of chips) {
      if (chip.age >= chip.life) continue;
      chip.age += dt;
      if (chip.age >= chip.life) continue;
      if (chip.spin) {
        chip.angle += chip.spin * dt;
        chip.speed.y -= 9.81 * dt;
        chip.pos.addScaledVector(chip.speed, dt);
        const surface = .15 + chip.size * .37;
        if (chip.pos.y < surface && chip.speed.y < 0) {
          chip.pos.y = surface;
          chip.speed.multiplyScalar(.54);
          chip.speed.y *= -.58;
          chip.spin = chip.speed.y > .42 ? chip.spin * .64 : 0;
        }
      }
      helper.position.copy(chip.pos);
      helper.rotation.set(chip.angle, chip.angle * .74, chip.angle * .56);
      const size = chip.size * Math.min(1, (chip.life - chip.age) * 1.5);
      helper.scale.set(size, size * .6, size * (chip.flat ? .12 : .76));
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
      const t = puff.age / puff.life;
      sprite.position.addScaledVector(puff.speed, dt);
      puff.speed.multiplyScalar(Math.exp(-2.2 * dt));
      puff.speed.y += dt * 1.65;
      sprite.material.rotation += puff.roll * (1 - t) * dt;
      const size = puff.size * (.19 + Math.sqrt(t));
      sprite.scale.set(size * 1.42, size * (.65 + t * .58), 1);
      sprite.material.opacity = puff.density * Math.min(1, t * 16) * (1 - t) ** 1.5;
    }
  }

  function reset() {
    for (const id of marks.keys()) clear(id);
    for (const chip of chips) chip.life = 0;
    for (const puff of dust) {
      puff.sprite.visible = false;
      puff.life = 0;
    }
    shards.reset();
    sound.reset();
    for (const source of sources) source.life = 0;
    debris.count = chipIndex = dustIndex = nextSource = vibration = phase = 0;
  }
  function shake() {
    if (reducedMotion.matches || vibration < .00005) return 0;
    return vibration * (.7 * Math.sin(phase * 95) + .3 * Math.sin(phase * 57));
  }
  return { mark, clear, burst, impact, shake, tick, reset };
}
