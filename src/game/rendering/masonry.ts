import {stableSlots} from './stableSlots';
import * as T from 'three/webgpu';
import { attribute, materialColor, mix, texture } from 'three/tsl';
import { brickTexture } from '../assets/facadeTextures';
import { thicknessAxis } from '../destruction/fracture';
import { structural } from '../destruction/structure';
import { interiorPart } from '../interior/identity';
import type { ApartmentPart as Part } from '../world/apartment';
import { roomSurfaces } from './rooms';
import type {Track} from './motion';

type Finish = 'brick' | 'wall' | 'wood' | 'tile' | 'plain';
type Moving = {boxes: readonly Part[]; matrix: T.Matrix4};
const unit = new T.BoxGeometry();
const p = unit.attributes.position, n = unit.attributes.normal, indices = unit.index!;
const identity = new T.Matrix4();
const capacity = 128;
const cells = 16;

// 每格的骨料、崩边和细小凹坑固定在断面坐标中，合并盒体或移动残骸时纹理不会跳动。
function coreTexture() {
  const pixels = 16, width = cells * pixels;
  const data = new Uint8ClampedArray(width * width * 4);
  let seed = 317;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  for (let row = 0; row < cells; row++) for (let col = 0; col < cells; col++) {
    const shade = 145 + rand() * 85;
    for (let y = 0; y < pixels; y++) for (let x = 0; x < pixels; x++) {
      const j = ((row * pixels + y) * width + col * pixels + x) * 4;
      const edge = x === pixels-1 || y === 0 ? .55 : x === 0 || y === pixels-1 ? 1.25 : 1;
      const grit = rand() < .07 ? 145 : 48;
      const value = shade * edge + (rand() - .5) * grit;
      data[j] = data[j+1] = data[j+2] = value;
      data[j+3] = 255;
    }
  }
  const map = new T.DataTexture(new Uint8Array(data.buffer), width, width);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

function gridScale(length: number, depth: boolean) {
  const count = Math.max(1, Math.round(length / (depth ? .05 : .1)));
  return (depth ? Math.min(30,count) : count) / (length * cells);
}

function finish(box: Part): Finish {
  if (interiorPart(box.id)) return 'plain';
  if (box.id.startsWith('shell/')) return box.material === 'brick' ? 'brick' : 'plain';
  if (box.kind === 'wall') return box.height > 3 ? 'wall' : 'plain';
  if (box.id.startsWith('120/slab/roof')) return 'plain';
  return box.id.startsWith('120/slab/2') ? 'wood' : 'tile';
}

// 按材质分页复用顶点和索引。只有换件时改写 UV 和颜色，刚体运动仅更新坐标与法线。
function page(scene: T.Scene, material: T.Material, style: Finish) {
  const geometry = new T.BufferGeometry();
  function attribute(name: string, size: number) {
    const data = new T.BufferAttribute(new Float32Array(capacity * p.count * size), size);
    geometry.setAttribute(name, data);
    return data;
  }
  const position = attribute('position', 3), normal = attribute('normal', 3);
  const uv = attribute('uv', 2), color = attribute('color', 3), broken = attribute('broken', 1);
  const elements = new Uint16Array(capacity * indices.count);
  for (let i = 0; i < elements.length; i++) {
    elements[i] = Math.floor(i / indices.count) * p.count + indices.getX(i % indices.count);
  }
  geometry.setIndex(new T.BufferAttribute(elements, 1));
  const mesh = new T.Mesh(geometry, material);
  mesh.name = '120 结构：' + style;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);

  const boxes: Part[] = [], poses: T.Matrix4[] = [];
  const point = new T.Vector3(), direction = new T.Vector3(), tint = new T.Color();
  function write(slot: number, box: Part, original: Part, matrix: T.Matrix4) {
    const changed = boxes[slot] !== box;
    if (!changed && poses[slot].equals(matrix)) return;
    boxes[slot] = box;
    (poses[slot] ??= new T.Matrix4()).copy(matrix);
    const slab = original.kind === 'floor' || original.id.startsWith('shell/threshold');
    const paint = style === 'brick' ? 0xd07854 : original.id.startsWith('shell/') ? 0xb6afa4 : box.color;
    const axis = thicknessAxis(original);
    const sx = gridScale(original.width,axis === 'x'), sy = gridScale(original.height,axis === 'y');
    const sz = gridScale(original.depth,axis === 'z');
    for (let i = 0; i < p.count; i++) {
      const j = slot * p.count + i;
      const x = box.x + p.getX(i) * box.width, y = box.y + p.getY(i) * box.height;
      const z = box.z + p.getZ(i) * box.depth;
      if (changed) {
        const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
        const inside = nx ? Math.abs(x-original.x) < original.width/2-.0001
          : ny ? Math.abs(y-original.y) < original.height/2-.0001
          : Math.abs(z-original.z) < original.depth/2-.0001;
        broken.setX(j, Number(inside));
        // 以原墙厚度判断断面，窄于墙厚的碎条不能把断面当作外皮。
        const face = slab ? ny && ny*(y-original.y) >= original.height/2-.0001
          : original.width < original.depth ? nx && nx*(x-original.x) >= original.width/2-.0001
          : nz && nz*(z-original.z) >= original.depth/2-.0001;
        tint.setHex(paint);
        let u = .23, v = .26;
        if (inside) {
          const gx = (x-original.x+original.width/2)*sx, gy = (y-original.y+original.height/2)*sy;
          const gz = (z-original.z+original.depth/2)*sz;
          u = nx ? gz : gx;
          v = ny ? gz : gy;
          const inset = axis === 'x' ? original.width/2-Math.abs(x-original.x)
            : axis === 'y' ? original.height/2-Math.abs(y-original.y) : original.depth/2-Math.abs(z-original.z);
          tint.setHex(box.material === 'concrete' ? 0xa8a196 : 0xcd825c)
            .multiplyScalar(1.14 - Math.min(.64,Math.max(0,inset)*6));
        } else if (!face && !interiorPart(original.id)) {
          tint.setHex(box.material === 'concrete' ? 0x948d82 : style === 'brick' ? 0xc07c65 : 0xb46d4c);
          if (style === 'wall') {
            const along = nx ? z-original.z : x-original.x;
            u = .75 + along/9.2;
            v = .5 + (ny ? z-original.z : y-original.y)/4.4;
            tint.setHex(0xfff3e4);
          }
          // 深处略暗，断口外沿保留亮边。只在几何变化时处理，不随镜头重算。
          const inset = slab ? original.height/2-Math.abs(y-original.y) : original.width < original.depth
            ? original.width/2-Math.abs(x-original.x) : original.depth/2-Math.abs(z-original.z);
          tint.multiplyScalar((.93 + .14*Math.sin(box.x*37+box.y*16+box.z*79)) * (1-Math.min(.4,Math.max(0,inset)*4)));
        } else if (style === 'wood' || style === 'tile') {
          if (ny < 0) tint.setRGB(.94, .96, .99);
          else { u = x / 2.4; v = z / 2.4; }
        } else if (style === 'wall') {
          u = .25 + .44*(nx ? -nx * (z - original.z) / original.depth : nz * (x - original.x) / original.width);
          v = .5 + (y - original.y) / original.height;
        }
        if (!inside && style === 'brick') {
          u = (nx ? z : x) / 3.52;
          v = (ny ? z : y) / 3.6;
        }
        uv.setXY(j, u, v);
        color.setXYZ(j, tint.r, tint.g, tint.b);
      }
      point.set(x, y, z).applyMatrix4(matrix);
      if (i % 4 === 0) direction.fromBufferAttribute(n, i).transformDirection(matrix);
      position.setXYZ(j, point.x, point.y, point.z);
      normal.setXYZ(j, direction.x, direction.y, direction.z);
    }
    if (changed) broken.needsUpdate = color.needsUpdate = uv.needsUpdate = true;
    position.needsUpdate = normal.needsUpdate = true;
  }
  function flush(count: number) {
    mesh.visible = count > 0;
    geometry.setDrawRange(0, count * indices.count);
    boxes.length = count;
  }
  return {write, flush};
}

export function masonry(scene: T.Scene, parts: readonly Part[]) {
  const maps = {brick: brickTexture(), ...roomSurfaces(), plain: null};
  const core = texture(coreTexture());
  const originals = new Map(parts.filter(structural).map(box => [box.id, box]));
  const batches = new Map<Finish, {
    material:T.Material; pages:ReturnType<typeof page>[]; count:number; fixed:ReturnType<typeof stableSlots<Part>>;
  }>();
  function group(box:Part) {
    const style=finish(originals.get(box.id) ?? box);
    let batch=batches.get(style);
    if (!batch) {
      // 楼板边缘和街侧砖皮共面，外皮优先；分离后仍能看见完整的楼板断面。
      const material = new T.MeshLambertNodeMaterial({
        map: maps[style], vertexColors: true,
        polygonOffset: style === 'brick', polygonOffsetUnits: -3,
      });
      material.colorNode = mix(materialColor, core, attribute('broken', 'float'));
      batch = {material,pages:[],count:0,fixed:stableSlots<Part>()};
      batches.set(style,batch);
    }
    return batch;
  }
  function add(batch:ReturnType<typeof group>, box:Part, matrix:T.Matrix4, track?:Track) {
    const original=originals.get(box.id) ?? box;
    const slot = batch.count++, index = Math.floor(slot / capacity);
    const target = batch.pages[index] ??= page(scene,batch.material,finish(original));
    target.write(slot % capacity,box,original,matrix);
    track?.(matrix,()=>target.write(slot % capacity,box,original,matrix));
  }
  let generation=-1;
  function sync(fixed:readonly Part[],moving:Iterable<Moving>,track?:Track,current=0) {
    for (const box of fixed) if (structural(box)) group(box).fixed.next.add(box);
    for (const batch of batches.values()) {
      for (const box of batch.fixed.pack(generation!==current)) add(batch,box,identity);
    }
    generation=current;
    for (const body of moving) for (const box of body.boxes) if (structural(box)) add(group(box),box,body.matrix,track);
    for (const batch of batches.values()) {
      for (const target of batch.pages) {
        const count = Math.min(capacity, batch.count);
        target.flush(count);
        batch.count -= count;
      }
    }
  }
  sync(parts, []);
  return {sync};
}
