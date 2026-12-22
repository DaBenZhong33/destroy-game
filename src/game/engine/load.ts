import * as T from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';

const maxFaces = 120_000, maxNodes = 2048;
const decode = new TextDecoder('utf-8', {fatal:true});
const invalid = '模型数据不完整或格式错误';
const complex = '模型过于复杂，请先简化到 12 万个三角面、2048 个节点以内';
const external = '仅支持不引用外部资源的本地模型';

function check(ok: unknown, message = invalid): asserts ok {
  if (!ok) throw new Error(message);
}

function integer(n: unknown, max: number) {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max;
}

// 仅保留几何、静态变换和材质底色。先检查声明的数量、层级和内存，再交给加载器分配数组。
function staticGlb(data: ArrayBuffer) {
  const view = new DataView(data);
  const word = (i: number) => view.getUint32(i,true);
  check(data.byteLength >= 28 && word(0) === 0x46546c67 && word(4) === 2 && word(8) === data.byteLength);
  const bytes = word(12), bin = 20 + bytes;
  check(word(16) === 0x4e4f534a && bytes % 4 === 0 && bin + 8 < data.byteLength);
  check(bytes <= 4 * 1024 * 1024,complex);
  check(word(bin+4) === 0x004e4942 && word(bin) === data.byteLength-bin-8);
  const omit = new Set(['extras','extensions','extensionsUsed','extensionsRequired','images','textures',
    'samplers','skins','skin','targets','weights','animations','cameras','camera','__proto__','constructor']);
  const model = JSON.parse(decode.decode(new Uint8Array(data,20,bytes)),(key,value) => {
    check(key !== 'uri',external);
    if (key === 'extensionsRequired') {
      check(Array.isArray(value) && value.every(v => v === 'KHR_mesh_quantization'), '请导出未压缩的普通 GLB 模型');
    }
    if (omit.has(key) || key.endsWith('Texture')) return undefined;
    if (key === 'name') return typeof value === 'string' ? value.slice(0,128) : undefined;
    return value;
  });
  const {buffers, bufferViews, accessors, meshes, nodes, scenes} = model;
  check(model.asset?.version === '2.0' && Array.isArray(buffers) && buffers.length === 1);
  check(integer(buffers[0].byteLength,word(bin)));
  for (const list of [bufferViews,accessors,meshes,nodes,scenes]) check(Array.isArray(list) && list.length);
  check(nodes.length <= maxNodes && meshes.length <= maxNodes && scenes.length <= 128 &&
    accessors.length <= 16_384 && bufferViews.length <= 16_384,complex);
  let budget = 0;
  for (const b of bufferViews) {
    check(b.buffer === 0 && integer(b.byteLength,word(bin)) && integer(b.byteOffset ?? 0,word(bin)-b.byteLength));
    if (b.byteStride !== undefined) check(integer(b.byteStride,252) && b.byteStride >= 4 && b.byteStride % 4 === 0);
    budget += b.byteLength;
    check(budget <= 48 * 1024 * 1024,complex);
  }
  for (const a of accessors) {
    check(!a.sparse && integer(a.bufferView,bufferViews.length-1),'暂不支持稀疏或无缓冲区的 GLB');
    check(integer(a.count,maxFaces*3) && a.count > 0,complex);
    const b = bufferViews[a.bufferView], offset = a.byteOffset ?? 0;
    check(integer(offset,b.byteLength) && a.count <= b.byteLength-offset);
  }
  let primitives = 0, vertices = 0;
  const costs: {faces:number; parts:number}[] = [];
  for (const mesh of meshes) {
    check(Array.isArray(mesh.primitives) && mesh.primitives.length);
    let cost = 0;
    for (const p of mesh.primitives) {
      check(++primitives <= 4096,complex);
      check((p.mode ?? 4) === 4 && integer(p.attributes?.POSITION,accessors.length-1),'只支持三角形网格');
      const pos = accessors[p.attributes.POSITION];
      check(pos.type === 'VEC3');
      vertices += pos.count;
      check(vertices <= maxFaces*12,complex);
      if (p.indices !== undefined) check(integer(p.indices,accessors.length-1) && accessors[p.indices].type === 'SCALAR');
      const count = p.indices === undefined ? pos.count : accessors[p.indices].count;
      check(count % 3 === 0);
      cost += count / 3;
    }
    costs.push({faces:cost,parts:mesh.primitives.length});
  }
  // 仅载入当前场景。拒绝循环父子关系，并按实例累计实际展开后的三角面。
  const scene = scenes[model.scene ?? 0];
  const seen = new Set<number>();
  let total = 0, expanded = 0;
  function visit(ids: unknown, depth: number) {
    check(Array.isArray(ids) && depth <= 96,complex);
    for (const i of ids) {
      check(integer(i,nodes.length-1) && !seen.has(i));
      seen.add(i);
      const node = nodes[i];
      if (node.mesh !== undefined) {
        check(integer(node.mesh,meshes.length-1));
        const cost = costs[node.mesh];
        total += cost.faces;
        expanded += cost.parts;
        check(total <= maxFaces && expanded <= maxNodes,complex);
      }
      if (node.children !== undefined) visit(node.children,depth+1);
    }
  }
  visit(scene.nodes,0);
  model.scenes = [scene];
  model.scene = 0;
  const json = new TextEncoder().encode(JSON.stringify(model));
  const padded = (json.length+3) & ~3;
  const binary = new Uint8Array(20+padded+data.byteLength-bin);
  binary.set(new Uint8Array(data,0,20));
  binary.fill(32,20,20+padded);
  binary.set(json,20);
  binary.set(new Uint8Array(data,bin),20+padded);
  const header = new DataView(binary.buffer);
  header.setUint32(8,binary.length,true);
  header.setUint32(12,padded,true);
  return binary.buffer;
}

function obj(data: ArrayBuffer, manager: T.LoadingManager) {
  const text = decode.decode(data).replace(/\\\r?\n/g,'');
  check(text.split('\n',800_001).length <= 800_000,complex);
  let faces = 0, groups = 0, vectors = 0, lines = 0;
  for (const [line] of text.matchAll(/[^\n]+/g)) {
    check(line.length < 65536 && ++lines <= 800_000,complex);
    const row = line.trim();
    if (row.startsWith('f')) {
      check(/^f\s/.test(row));
      const n = row.split(/\s+/).length - 3;
      check(n > 0);
      faces += n;
      check(faces <= maxFaces,complex);
    } else if (/^(?:o|g|usemtl)\s/.test(row)) check(++groups <= maxNodes*2,complex);
    else if (/^v[nt]?\s/.test(row)) check(++vectors <= maxFaces*6,complex);
    else check(!/^[pl]/.test(row),'只支持面模型，不支持线条或点云');
  }
  check(faces > 0,'模型中没有三角面');
  return new OBJLoader(manager).parse(text);
}

function stl(data: ArrayBuffer, manager: T.LoadingManager) {
  check(data.byteLength >= 84);
  const count = new DataView(data).getUint32(80,true);
  if (84 + count*50 === data.byteLength) check(count > 0 && count <= maxFaces,complex);
  else {
    const text = decode.decode(data);
    check(/^solid\b/.test(text) && /endsolid\b/.test(text));
    let faces = 0, groups = 0, corners = 0;
    let inSolid = false, inFace = false;
    for (const [token] of text.matchAll(/\b(?:solid|endsolid|facet|endfacet|vertex)\b/g)) {
      if (token === 'solid') {
        check(!inSolid && ++groups <= maxNodes);
        inSolid = true;
      } else if (token === 'endsolid') {
        check(inSolid && !inFace);
        inSolid = false;
      } else if (token === 'facet') {
        check(inSolid && !inFace);
        check(++faces <= maxFaces,complex);
        inFace = true;
        corners = 0;
      } else if (token === 'endfacet') {
        check(inFace && corners === 3);
        inFace = false;
      } else check(inFace && ++corners <= 3);
    }
    check(faces > 0 && !inSolid && !inFace);
  }
  const geo = new STLLoader(manager).parse(data);
  return new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:!!geo.getAttribute('color')}));
}

function validate(root: T.Object3D) {
  root.updateMatrixWorld(true);
  const visited = new Set<T.BufferGeometry>();
  let faces = 0, nodes = 0;
  root.traverse(mesh => {
    if (!(mesh instanceof T.Mesh)) return;
    check(++nodes <= maxNodes,complex);
    const geo: T.BufferGeometry = mesh.geometry;
    const pos = geo.getAttribute('position');
    check(pos?.itemSize === 3 && mesh.matrixWorld.elements.every(Number.isFinite));
    faces += (geo.index?.count ?? pos.count)/3;
    check(Number.isInteger(faces) && faces <= maxFaces,complex);
    if (visited.has(geo)) return;
    visited.add(geo);
    for (let i=0;i<pos.count;i++) check(Number.isFinite(pos.getX(i)+pos.getY(i)+pos.getZ(i)));
    if (geo.index) for (let i=0;i<geo.index.count;i++) check(integer(geo.index.getX(i),pos.count-1));
  });
  check(faces > 0,'模型中没有三角面');
}

export async function loadModel(name: string, data: ArrayBuffer): Promise<T.Object3D> {
  check(data.byteLength > 0 && data.byteLength <= 16*1024*1024,'请选择不超过 16 MiB 的非空模型');
  const manager = new T.LoadingManager().setURLModifier(() => { throw new Error(external); });
  let root: T.Object3D | undefined;
  try {
    if (/\.glb$/i.test(name)) root = (await new GLTFLoader(manager).parseAsync(staticGlb(data),'')).scene;
    else if (/\.obj$/i.test(name)) root = obj(data,manager);
    else if (/\.stl$/i.test(name)) root = stl(data,manager);
    else throw new Error('仅支持 GLB、OBJ 和 STL 文件');
    validate(root);
    return root;
  } catch (error) {
    if (root) disposeModel(root);
    if (error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)) throw error;
    throw new Error(invalid);
  }
}

export function disposeModel(root: T.Object3D) {
  const resources = new Set<T.Material | T.Texture | T.BufferGeometry>();
  root.traverse(node => {
    if (!(node instanceof T.Mesh || node instanceof T.Line || node instanceof T.Points)) return;
    resources.add(node.geometry);
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      resources.add(material);
      for (const key of Object.values(material)) if (key instanceof T.Texture) resources.add(key);
    }
  });
  for (const resource of resources) resource.dispose();
}

// 样品只提供普通静态网格，与导入文件走相同的材质识别、体素化和支撑判定。
export function exampleModel(): T.Object3D {
  const root = new T.Group();
  root.name = '红砖水塔';
  function finish(name: string, color: number) {
    return new T.MeshStandardMaterial({name,color,metalness:name.includes('钢') ? .66 : 0,
      transparent:name.includes('玻璃'),opacity:name.includes('玻璃') ? .64 : 1});
  }
  const iron = finish('深灰钢材',0x364553), brass = finish('橙黄钢漆',0xffb72e);
  const teal = finish('湖绿钢板',0x009e9d), trim = finish('乳白钢漆',0xf2f0d8);
  const brick = finish('红砖',0xd35537), dark = finish('烧结砖',0xac3f32);
  const mortar = finish('混凝土',0xc2ccc7), wood = finish('橡木',0xb17139);
  const glass = finish('蓝玻璃',0x75dff4), red = finish('红漆钢管',0xe0402b);
  function mesh(material: T.Material, geometry: T.BufferGeometry, x: number, y: number, z: number) {
    const obj = new T.Mesh(geometry,material);
    obj.position.set(x,y,z);
    obj.name = material.name;
    root.add(obj);
    return obj;
  }
  const unit = new T.BoxGeometry();
  function box(m:T.Material, x:number, y:number, z:number, w:number, h:number, d:number) {
    mesh(m,unit,x,y,z).scale.set(w,h,d);
  }
  for (const side of [-1,1]) {
    const x = side * 1.25;
    for (const z of [-.85,.85]) {
      box(mortar,x,.15,z,.7,.3,.7);
      for (let i=0;i<7;i++) box(i%3 === 1 ? dark : brick,x,.4+i*.2,z,.5,.2,.5);
      box(mortar,x,1.8,z,.7,.2,.7);
      box(wood,x,2,z,.5,.2,.7);
    }
    box(wood,x,1.65,0,.3,.3,1.2);
    box(wood,x,2,0,.5,.2,1.2);
    box(brick,x,.55,0,.3,.5,1.2);
    box(mortar,x,.25,0,.5,.1,1.2);
    box(glass,x,1.15,0,.1,.7,1.2);
    box(iron,x,1.15,0,.2,.7,.1);
    box(wood,0,1.95,side*.85,2,.3,.5);
    box(wood,side*.85,1.65,.85,.3,.3,.4);
    box(wood,side*.65,1.75,.85,.1,.1,.4);
  }
  box(iron,0,2.2,0,3.8,.2,2.6);
  box(brass,0,2.2,1.35,3.8,.2,.1);
  for (let i=-4;i<=4;i++) box(iron,i*.4,2.2,1.42,.2,.2,.06);

  function cylinder(m: T.Material, y: number, top: number, bottom: number, height: number) {
    mesh(m,new T.CylinderGeometry(top,bottom,height,32),0,y,0);
  }
  cylinder(iron,2.4,1.2,1.2,.2);
  cylinder(teal,3,1.12,1.12,1);
  cylinder(trim,3,1.15,1.15,.2);
  cylinder(brass,3.55,1.2,1.2,.1);
  cylinder(iron,3.7,.67,1.18,.2);
  cylinder(teal,3.9,.44,.44,.2);
  for (const x of [-1.8,-1.4]) box(brass,x,2.1,1.05,.1,2.6,.1);
  for (let i=0;i<=8;i++) box(brass,-1.6,.85+i*.3,1.05,.3,.1,.1);
  box(brass,-1.35,3.35,1.05,.2,.1,.1);
  box(brass,-1.25,3.35,.65,.1,.1,.8);
  box(brass,-1.15,3.35,.25,.2,.1,.1);
  box(red,1.7,1.3,.45,.2,1.6,.2);
  box(red,1.55,.6,.45,.3,.2,.2);
  box(red,1.7,1.3,.75,.2,.2,.4);
  mesh(red,new T.CylinderGeometry(.26,.26,.14,16),1.7,1.3,.98).rotation.x = Math.PI/2;
  box(trim,1.7,1.3,1.1,.2,.2,.1);
  root.updateMatrixWorld();
  return root;
}
