import * as T from 'three/webgpu';
import type {ApartmentPart as Part} from '../world/apartment';
import type {Track} from './motion';
import type {WorldState} from '../world/state';

const capacity = 128;

// 树冠仍按方格切削；用镂空的小叶簇使掉下的枝叶之间能透光。
function canopy() {
  const data = new Uint8Array(12*12*4);
  let seed = 67;
  const random = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296;
  for (let i=0;i<data.length;i+=4) {
    const brightness = 154+Math.floor(random()*4)*33;
    data.set([brightness,brightness,brightness*.87,random()<.87 ? 255 : 0],i);
  }
  const map = new T.DataTexture(data,12,12);
  map.needsUpdate = true;
  return map;
}
function batch(scene: T.Scene, glass: boolean, leaves: boolean, track?: Track) {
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
  const boxes: Part[] = [], poses: (T.Matrix4 | undefined)[] = [];
  let count = 0;
  function write(index: number, local: T.Matrix4, pose?: T.Matrix4) {
    const mesh = pages[Math.floor(index/capacity)];
    mesh.setMatrixAt(index%capacity,pose ? matrix.multiplyMatrices(pose,local) : local);
    mesh.instanceMatrix.needsUpdate = true;
    if (pose) (poses[index] ??= new T.Matrix4()).copy(pose);
    else poses[index] = undefined;
  }
  function add(box: Part, local: T.Matrix4, pose?: T.Matrix4) {
    const index = count++, page = Math.floor(index/capacity), slot = index%capacity;
    let mesh = pages[page];
    if (!mesh) {
      mesh = new T.InstancedMesh(geometry, material, capacity);
      // 残件换槽时矩阵和颜色必须同帧上传，否则新槽会短暂显示默认白色。
      mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(capacity*3),3)
        .setUsage(T.DynamicDrawUsage);
      mesh.name = '体素残件';
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = !glass;
      scene.add(mesh);
      pages.push(mesh);
    }
    if (pose && track) track(pose,()=>write(index,local,pose));
    if (boxes[index] === box) {
      if (pose ? poses[index]?.equals(pose) : !poses[index]) return;
    } else {
      boxes[index] = box;
      mesh.setColorAt(slot,color.setHex(box.color));
      mesh.instanceColor!.needsUpdate = true;
    }
    write(index,local,pose);
  }
  function flush() {
    boxes.length = poses.length = count;
    for (const mesh of pages) {
      mesh.count = Math.min(count, capacity);
      mesh.visible = mesh.count > 0;
      count -= mesh.count;
    }
  }
  return {add, flush};
}

export function fragments(scene: T.Scene, track?: Track) {
  const batches = new Map<number,ReturnType<typeof batch>>();
  const cache = new WeakMap<Part,T.Matrix4>();
  function add(box: Part, pose?: T.Matrix4) {
    // 破损挂画只裁剪绘制用色块；碰撞体、命中和存档均只认外层余料盒。
    if (box.pixels) {
      for (const p of box.pixels) {
        const x0=Math.max(p.x-p.width/2,box.x-box.width/2), x1=Math.min(p.x+p.width/2,box.x+box.width/2);
        const y0=Math.max(p.y-p.height/2,box.y-box.height/2), y1=Math.min(p.y+p.height/2,box.y+box.height/2);
        const z0=Math.max(p.z-p.depth/2,box.z-box.depth/2), z1=Math.min(p.z+p.depth/2,box.z+box.depth/2);
        if (Math.min(x1-x0,y1-y0,z1-z0)>1e-7) add({...p,x:(x0+x1)/2,y:(y0+y1)/2,z:(z0+z1)/2,
          width:x1-x0,height:y1-y0,depth:z1-z0},pose);
      }
      return;
    }
    const glass = box.material === 'glass';
    const leaves = box.material==='fabric' && box.id.startsWith('prop/tree:');
    const key = Number(leaves)*2 + Number(glass);
    let group = batches.get(key);
    if (!group) batches.set(key, group = batch(scene,glass,leaves,track));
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
  function street(parts:readonly Part[],world:Pick<WorldState,'missing'|'remnants'>,replaced:Set<string>) {
    for (const p of parts) {
      if (world.missing.has(p.id)) continue;
      const rest = world.remnants.get(p.id);
      if (!rest) add(p);
      else {
        replaced.add(p.id);
        for (const box of rest) add(box);
      }
    }
  }
  return {add,street,flush() { for (const group of batches.values()) group.flush(); }};
}
