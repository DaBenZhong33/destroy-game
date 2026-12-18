import * as T from 'three/webgpu';
import { brickTexture } from '../assets/facadeTextures';
import { structural } from '../destruction/structure';
import type { ApartmentPart as Part } from '../world/apartment';
import { roomSurfaces } from './rooms';

type Finish = 'brick' | 'wall' | 'wood' | 'tile' | 'plain';
type Moving = {boxes: readonly Part[]; matrix: T.Matrix4};
const unit = new T.BoxGeometry();
const p = unit.attributes.position, n = unit.attributes.normal, indices = unit.index!;
const identity = new T.Matrix4();
const capacity = 128;

function finish(box: Part): Finish {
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
  const uv = attribute('uv', 2), color = attribute('color', 3);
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
    for (let i = 0; i < p.count; i++) {
      const j = slot * p.count + i;
      const x = box.x + p.getX(i) * box.width, y = box.y + p.getY(i) * box.height;
      const z = box.z + p.getZ(i) * box.depth;
      if (changed) {
        const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
        // 以原墙厚度判断断面，窄于墙厚的碎条不能把断面当作外皮。
        const face = slab ? ny && ny*(y-original.y) >= original.height/2-.0001
          : original.width < original.depth ? nx && nx*(x-original.x) >= original.width/2-.0001
          : nz && nz*(z-original.z) >= original.depth/2-.0001;
        tint.setHex(paint);
        let u = .23, v = .26;
        if (!face) {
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
        if (style === 'brick') {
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
    if (changed) color.needsUpdate = uv.needsUpdate = true;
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
  const originals = new Map(parts.filter(structural).map(box => [box.id, box]));
  const batches = new Map<Finish, {material: T.Material; pages: ReturnType<typeof page>[]; count: number}>();
  function add(box: Part, matrix: T.Matrix4) {
    if (!structural(box)) return;
    const original = originals.get(box.id) ?? box;
    const style = finish(original);
    let batch = batches.get(style);
    if (!batch) {
      // 楼板边缘和街侧砖皮共面，外皮优先；分离后仍能看见完整的楼板断面。
      const material = new T.MeshLambertMaterial({
        map: maps[style], vertexColors: true,
        polygonOffset: style === 'brick', polygonOffsetUnits: -3,
      });
      batch = {material, pages: [], count: 0};
      batches.set(style, batch);
    }
    const slot = batch.count++, index = Math.floor(slot / capacity);
    const target = batch.pages[index] ??= page(scene, batch.material, style);
    target.write(slot % capacity, box, original, matrix);
  }
  function sync(fixed: readonly Part[], moving: Iterable<Moving>) {
    for (const box of fixed) add(box, identity);
    for (const body of moving) for (const box of body.boxes) add(box, body.matrix);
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
