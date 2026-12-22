import * as T from 'three/webgpu';
import type { ApartmentPart } from '../world/apartment';
import { glassShards } from './glass';
import { impulseAudio } from './impulseAudio';

import { voxels } from './voxels';
type Point = [number, number, number];

function dustTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  let seed = 129;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  ctx.translate(128, 128);
  for (let i = 0; i < 47; i++) {
    const angle = rand()*Math.PI*2, r = Math.sqrt(rand())*76;
    const x = Math.cos(angle)*r, y = Math.sin(angle)*r, radius = 22+rand()*35;
    const gradient = ctx.createRadialGradient(x,y,0,x,y,radius);
    gradient.addColorStop(0,'#ffffff82');
    gradient.addColorStop(1,'#ffffff00');
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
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

export function createImpacts(scene: T.Scene, streetHeight:(x:number,z:number)=>number = ()=>.15) {
  const sound = impulseAudio();
  const shards = glassShards(scene);
  const blocks = voxels(scene, streetHeight);
  const chips = Array.from({length: 384}, () => ({
    pos: new T.Vector3(), speed: new T.Vector3(), life: 0, age: 0, size: 0,
    color: new T.Color(), flat: false, angle: 0, spin: 0, spark:false,
  }));
  const stone = new T.BoxGeometry();
  const debris = new T.InstancedMesh(stone, new T.MeshLambertMaterial(), chips.length);
  const sparks = new T.InstancedMesh(stone, new T.MeshBasicMaterial({toneMapped:false}), chips.length);
  const forward = new T.Vector3(0,0,1), travel = new T.Vector3();
  debris.name = '局部碎屑';
  sparks.name = '金属火花';
  for (const mesh of [debris,sparks]) {
    mesh.frustumCulled = false;
    mesh.setColorAt(0, chips[0].color);
    mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    scene.add(mesh);
  }
  const cloud = dustTexture();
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

  function scatter(part: ApartmentPart, point: Point, strength: number, ground: boolean) {
    const { axis, sign } = nearest(part, point);
    const flat = ['glass', 'wood', 'metal', 'fabric'].includes(part.material);
    const tint = part.material === 'glass' ? 0xbce6f5 : part.color;
    const count = Math.ceil((flat ? 12 : ground ? 16 : 18) * strength);
    for (let i = 0; i < count; i++) {
      const chip = chips[chipIndex++ % chips.length];
      chip.pos.set(...point);
      chip.speed.set((Math.random() - .5) * 6, Math.random() * 4, (Math.random() - .5) * 6);
      if (!ground) chip.speed.setComponent(axis, sign * (.43 + Math.random() * 3.1));
      chip.speed.multiplyScalar(strength);
      chip.age = 0;
      chip.life = 2 + Math.random() * 4;
      chip.size = (.018 + Math.random() * .08 * strength)*(flat || ground ? 1 : .48);
      chip.angle = Math.random() * 6;
      chip.spin = 7 + Math.random() * 18;
      chip.color.setHex(tint).multiplyScalar(0.67 + Math.random() * 0.71);
      chip.flat = flat;
      chip.spark = part.material==='metal' && !ground && i%2===0;
      if (chip.spark) {
        chip.life = .08 + Math.random()*.16;
        chip.size = .008 + Math.random()*.008;
        chip.speed.setComponent(axis, sign*(.3+Math.random()*.9));
        chip.speed.y -= 1.2;
      }
    }
  }

  function burst(part: ApartmentPart, point: Point, dir?:T.Vector3, area=false, single=false) {
    if (single) {
      if (part.material==='metal') scatter(part,point,.25,false);
    } else if (part.material === 'glass') shards.split(part, point);
    else scatter(part, point, 1, false);
    const wood = part.material==='wood';
    if (dir && (part.material==='brick' || part.material==='concrete' || wood)) {
      const size = single ? .12 : area ? 1.12 : wood ? .26 : .43;
      const count = single ? 1 : area ? 6 : wood ? 2 : 3;
      for(let i=0;i<count;i++) {
        const puff = dust[dustIndex++ % dust.length];
        const angle = (i+Math.random())*2.4;
        puff.sprite.position.set(...point).addScaledVector(dir,-.06);
        puff.speed.set(Math.sin(angle)*size,(.5+Math.random())*size,Math.cos(angle)*size)
          .addScaledVector(dir,-.26);
        puff.sprite.position.addScaledVector(puff.speed,.19);
        puff.age = 0;
        puff.life = .24+size*.46+Math.random()*.15;
        puff.size = size*(.77+Math.random()*.47);
        puff.density = single ? .15 : wood ? .22 : .31;
        puff.roll = Math.random()*1.3-.65;
        puff.sprite.material.rotation = angle;
        puff.sprite.material.color.setHex(wood?0xc79d62:part.material==='brick'?0xc9896b:0xb3b4ae).lerp(pale,.46);
      }
    }
    vibration = Math.max(vibration, single ? .001 : part.material === 'glass' ? .002 : area ? .009 : .005);
    sound.play(part.material, single ? .44 : area ? 1 : .78, false);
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
    blocks.tick(dt);
    debris.count = sparks.count = 0;
    for (const chip of chips) {
      if (chip.age >= chip.life) continue;
      chip.age += dt;
      if (chip.age >= chip.life) continue;
      if (chip.spin) {
        chip.angle += chip.spin * dt;
        chip.speed.y -= 9.81 * dt;
        chip.pos.addScaledVector(chip.speed, dt);
        const surface = (chip.pos.y<.25 ? streetHeight(chip.pos.x,chip.pos.z) : 0) + chip.size * .37;
        if (chip.pos.y < surface && chip.speed.y < 0) {
          chip.pos.y = surface;
          chip.speed.multiplyScalar(.54);
          chip.speed.y *= -.58;
          chip.spin = chip.speed.y > .42 ? chip.spin * .64 : 0;
        }
      }
      helper.position.copy(chip.pos);
      if (chip.spark) {
        const heat = 1-chip.age/chip.life;
        chip.color.setRGB(1,.24+.73*heat,.015+.51*heat*heat);
        helper.quaternion.setFromUnitVectors(forward,travel.copy(chip.speed).normalize());
        helper.scale.set(chip.size*heat,chip.size*heat,chip.size*heat*8);
      } else {
        helper.rotation.set(chip.angle, chip.angle * .74, chip.angle * .56);
        const size = chip.size * Math.min(1, (chip.life - chip.age) * 1.5);
        helper.scale.set(size, size * .75, size * (chip.flat ? .16 : .86));
      }
      helper.updateMatrix();
      const mesh = chip.spark ? sparks : debris;
      mesh.setMatrixAt(mesh.count, helper.matrix);
      mesh.setColorAt(mesh.count++, chip.color);
    }
    for (const mesh of [debris,sparks]) if (mesh.count) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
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
    blocks.reset();
    for (const chip of chips) chip.life = 0;
    for (const puff of dust) {
      puff.sprite.visible = false;
      puff.life = 0;
    }
    shards.reset();
    sound.reset();
    for (const source of sources) source.life = 0;
    sparks.count = debris.count = chipIndex = dustIndex = nextSource = vibration = phase = 0;
  }
  function shake() {
    if (reducedMotion.matches || vibration < .00005) return 0;
    return vibration * (.7 * Math.sin(phase * 95) + .3 * Math.sin(phase * 57));
  }
  return { blocks, burst, impact, shake, tick, reset, tapGlass:()=>sound.play('glass',.3,false) };
}
