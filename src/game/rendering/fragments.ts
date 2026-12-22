import * as T from 'three/webgpu';
import type {ApartmentPart as Part} from '../world/apartment';

const capacity = 128;

// 树冠仍按方格切削；用镂空的小叶簇使掉下的枝叶之间能透光。
function canopy() {
  const data = new Uint8Array(32*32*4);
  let seed = 67;
  const random = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296;
  for (let i=0;i<data.length;i+=4) {
    const brightness = 120+Math.floor(random()*135);
    data.set([brightness,brightness,brightness*.8,random()<.38 ? 255 : 0],i);
  }
  const map = new T.DataTexture(data,32,32);
  map.needsUpdate = true;
  return map;
}
function batch(scene: T.Scene, glass: boolean, leaves: boolean) {
  const geometry = new T.BoxGeometry();
  const colors = [];
  for (const f of [1,.88,1.08,.58,.93,.82]) for (let i=0;i<4;i++)
    colors.push(f,f,f,glass ? .56 : 1);
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,4));
  const material = glass ? new T.MeshPhongMaterial({transparent:true,depthWrite:false,vertexColors:true,
    specular:0xffffff, shininess:78}) : new T.MeshLambertMaterial({vertexColors:true,
      map:leaves ? canopy() : null, alphaTest:leaves ? .5 : 0});
  const pages: T.InstancedMesh[] = [];
  const color = new T.Color(), matrix = new T.Matrix4();
  let count = 0;
  function add(box: Part, local: T.Matrix4, pose?: T.Matrix4) {
    const page = Math.floor(count / capacity), slot = count++ % capacity;
    let mesh = pages[page];
    if (!mesh) {
      mesh = new T.InstancedMesh(geometry, material, capacity);
      mesh.name = '体素残件';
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

export function fragments(scene: T.Scene) {
  const batches = new Map<number,ReturnType<typeof batch>>();
  const cache = new WeakMap<Part,T.Matrix4>();
  function add(box: Part, pose?: T.Matrix4) {
    const glass = box.material === 'glass';
    const leaves = box.material==='fabric' && box.id.startsWith('prop/tree:');
    const key = Number(leaves)*2 + Number(glass);
    let group = batches.get(key);
    if (!group) batches.set(key, group = batch(scene,glass,leaves));
    let local = cache.get(box);
    if (!local) {
      local = new T.Matrix4().makeScale(box.width,box.height,box.depth);
      if (box.slope) {
        const {axis,rotation} = box.slope;
        const scale = new T.Vector3(box.width,box.height,box.depth);
        scale[axis] /= Math.cos(rotation);
        if (axis==='z') local.makeRotationX(rotation);
        else local.makeRotationZ(rotation);
        local.scale(scale);
      }
      local.setPosition(box.x,box.y,box.z);
      cache.set(box, local);
    }
    group.add(box,local,pose);
  }
  return {add, flush() { for (const group of batches.values()) group.flush(); }};
}
