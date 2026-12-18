import * as T from 'three/webgpu';
import type {ApartmentPart as Part} from '../world/apartment';

// 断片在单位盒内沿厚度挤出，整片保留或失托的物件只切小角，玻璃碎片则有尖角。
function prism(glass: boolean, broken: boolean) {
  const outline = !broken ? [[-.5,-.5],[.46,-.5],[.5,-.46],[.5,.5],[-.5,.5]]
    : glass ? [[-.5,-.48],[.17,-.5],[.5,-.08],[.22,.5],[-.26,.27],[-.44,.03]]
    : [[-.5,-.42],[-.31,-.5],[.5,-.5],[.5,.27],[.37,.36],[.31,.5],[-.48,.5]];
  const shape = new T.Shape(outline.map(([x,y]) => new T.Vector2(x,y)));
  const geometry = new T.ExtrudeGeometry(shape, {depth:1, bevelEnabled:false}).translate(0,0,-.5);
  const normals = geometry.attributes.normal;
  const tint = new T.BufferAttribute(new Float32Array(normals.count * 4), 4);
  for (let i=0; i<normals.count; i++) {
    if (Math.abs(normals.getZ(i)) > .99) tint.setXYZW(i, 1,1,1, glass ? .48 : 1);
    else if (glass) tint.setXYZW(i, 1.8,1.6,1.45,.94);
    else tint.setXYZW(i, .82,.79,.74,1);
  }
  geometry.setAttribute('color', tint);
  return geometry;
}

const capacity = 128;
function batch(scene: T.Scene, glass: boolean, broken: boolean) {
  const geometry = prism(glass, broken);
  const material = glass ? new T.MeshPhongMaterial({transparent:true,depthWrite:false,vertexColors:true,
    specular:0xffffff, shininess:78}) : new T.MeshLambertMaterial({vertexColors:true});
  const pages: T.InstancedMesh[] = [];
  const color = new T.Color(), matrix = new T.Matrix4();
  let count = 0;
  function add(box: Part, local: T.Matrix4, pose?: T.Matrix4) {
    const page = Math.floor(count / capacity), slot = count++ % capacity;
    let mesh = pages[page];
    if (!mesh) {
      mesh = new T.InstancedMesh(geometry, material, capacity);
      mesh.name = glass ? '120 玻璃残片' : '120 附件残片';
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = !glass;
      scene.add(mesh);
      pages.push(mesh);
    }
    mesh.setMatrixAt(slot, pose ? matrix.multiplyMatrices(pose, local) : local);
    mesh.setColorAt(slot, color.setHex(box.color));
  }
  function flush() {
    for (const mesh of pages) {
      mesh.count = Math.min(count, capacity);
      mesh.visible = mesh.count > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true;
      count -= mesh.count;
    }
  }
  return {add, flush};
}

export function fragments(scene: T.Scene, parts: ReadonlyMap<string,Part>) {
  const batches = new Map<number,ReturnType<typeof batch>>();
  const cache = new WeakMap<Part,T.Matrix4>();
  const turn = new T.Matrix4();
  function add(box: Part, pose?: T.Matrix4) {
    const glass = box.material === 'glass', original = parts.get(box.id);
    const broken = !!pose && (!original || box.width !== original.width || box.height !== original.height ||
      box.depth !== original.depth);
    const key = Number(glass)*2 + Number(broken);
    let group = batches.get(key);
    if (!group) batches.set(key, group = batch(scene,glass,broken));
    let local = cache.get(box);
    if (!local) {
      // 沿最薄轴放置断面，旋转在尺寸缩放前完成，长条和窗格都不会越出碰撞盒。
      const thickness = Math.min(box.width,box.height,box.depth);
      local = new T.Matrix4().makeScale(box.width,box.height,box.depth);
      if (thickness === box.width) local.multiply(turn.makeRotationY(Math.PI/2));
      else if (thickness === box.height) local.multiply(turn.makeRotationX(Math.PI/2));
      const variant = Math.floor(box.x*43 + box.y*17 + box.z*29) & 3;
      local.multiply(turn.makeRotationZ(variant*Math.PI/2)).setPosition(box.x,box.y,box.z);
      cache.set(box, local);
    }
    group.add(box,local,pose);
  }
  return {add, flush() { for (const group of batches.values()) group.flush(); }};
}
