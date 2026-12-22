import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadModel,exampleModel,disposeModel} from '../src/game/engine/load.ts';
import {voxelize} from '../src/game/engine/voxelize.ts';
import {inferMaterial} from '../src/game/engine/materials.ts';
import {connected} from '../src/game/destruction/connectivity.ts';

const encode = text => new TextEncoder().encode(text).buffer;
const positions = new Float32Array([0,0,0, 1,0,0, 0,1,0]);
function glb(edit = () => {}) {
  const json = {
    asset:{version:'2.0'}, scenes:[{nodes:[0]}], nodes:[{mesh:0,translation:[2,1,0]}],
    meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],
    materials:[{name:'红砖',pbrMetallicRoughness:{baseColorFactor:[.8,.1,.05,1]}}],
    buffers:[{byteLength:36}], bufferViews:[{buffer:0,byteLength:36}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[0,0,0],max:[1,1,0]}],
  };
  edit(json);
  const bytes = encode(JSON.stringify(json));
  const n = Math.ceil(bytes.byteLength/4)*4;
  const data = new Uint8Array(n+28+36);
  new Uint32Array(data.buffer,0,5).set([0x46546c67,2,data.byteLength,n,0x4e4f534a]);
  data.fill(32,20,20+n);
  data.set(new Uint8Array(bytes),20);
  new Uint32Array(data.buffer,n+20,2).set([36,0x004e4942]);
  data.set(new Uint8Array(positions.buffer),n+28);
  return data.buffer;
}

test('本地 GLB 读取静态变换和材质底色，不发起外部请求',async t => {
  const request = t.mock.method(globalThis,'fetch',() => { throw Error('意外联网'); });
  const model = await loadModel('三角.GLB',glb());
  const mesh = model.children[0];
  assert.equal(mesh.geometry.attributes.position.count,3);
  assert.equal(mesh.position.x,2);
  assert.equal(mesh.material.name,'红砖');
  assert.equal(mesh.material.color.r,.8);
  disposeModel(model);
  for (const bad of [
    glb(j => j.images=[{uri:'https://example.invalid/map.png'}]),
    glb(j => j.buffers[0].uri='file:///missing.bin'),
    glb(j => j.nodes[0].children=[0]),
    glb(j => j.accessors[0].count=2**31),
    glb(j => j.bufferViews[0].byteLength=99999),
    glb().slice(0,23),
  ]) await assert.rejects(loadModel('问题.glb',bad));
  assert.equal(request.mock.callCount(),0);
});

test('带中文材质名的 OBJ、文本和二进制 STL 都能读取',async () => {
  const obj = encode('o 测试\nv 0 0 0\nv 1 0 0\nv 0 1 0\nusemtl 木材\nf -3 -2 -1\n');
  const model = await loadModel('木.obj',obj);
  assert.equal(model.children[0].material.name,'木材');
  disposeModel(model);
  const text = encode('solid a\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid a\n');
  const binary = new ArrayBuffer(134);
  new DataView(binary).setUint32(80,1,true);
  new Float32Array(binary,96,9).set(positions);
  for (const data of [text,binary]) {
    const stl = await loadModel('三角.stl',data);
    assert.deepEqual(stl.geometry.attributes.position.array,positions);
    disposeModel(stl);
  }
});

test('拒绝异常尺寸、无效二进制面数、越界顶点和非模型文件',async () => {
  const broken = new ArrayBuffer(84);
  new DataView(broken).setUint32(80,0xffffffff,true);
  await assert.rejects(loadModel('截断.stl',broken));
  await assert.rejects(loadModel('错误.obj',encode('v 0 0 0\nf 1 2 3')));
  await assert.rejects(loadModel('空.obj',encode('v 0 0 0')));
  await assert.rejects(loadModel('过大.glb',new ArrayBuffer(16*1024*1024+1)),/16 MiB/);
  await assert.rejects(loadModel('三角.gltf',glb()),/仅支持/);
});

test('内置样品按普通网格体素化，各档精度支撑相接，释放共享几何和材质只执行一次',() => {
  const tower = exampleModel();
  for (const pitch of [.1,.15,.2]) {
    const {boxes} = voxelize(tower,{length:4,pitch,name:tower.name,solid:true,foundation:true,resolve:inferMaterial});
    assert.deepEqual(new Set(boxes.map(b => b.material)),new Set(['brick','concrete','glass','wood','metal']));
    assert.equal(connected(boxes.map(b => ({width:b.w,height:b.h,depth:b.d,
      x:b.x+b.w/2,y:b.y+b.h/2,z:b.z+b.d/2}))).length,1);
  }
  let released = 0;
  const shared = tower.children[0];
  shared.geometry.addEventListener('dispose',() => released++);
  shared.material.addEventListener('dispose',() => released++);
  disposeModel(tower);
  assert.equal(released,2);
});
