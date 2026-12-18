import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4, Scene, Vector3} from 'three/webgpu';
import {voxels} from '../src/game/effects/voxels.ts';

const part={kind:'step',material:'concrete',width:2.24,height:.19,depth:.32,color:0xb7a48c};
const cut={x:0,y:1.6,z:0,radius:1.16};
const dir=new Vector3(0,0,1);
const cell={width:.1,height:.1,depth:.05};
function setup() {
  const scene=new Scene(), blocks=voxels(scene);
  const mesh=scene.children[0];
  function read(i) {
    const matrix=new Matrix4();
    mesh.getMatrixAt(i,matrix);
    return matrix.elements;
  }
  return {blocks,mesh,read};
}

test('逐层散块不重复偏移，整列厚踏步沿残骸局部轴拆分', () => {
  const {blocks,mesh,read}=setup();
  blocks.emit(part,cut,dir,0,1.6,-.05,cell);
  const matrix=new Matrix4().makeRotationY(Math.PI/2).setPosition(-8,3,10);
  blocks.emit(part,cut,dir,0,1.6,0,{...cell,depth:.32,matrix});
  blocks.tick(0);
  assert.equal(mesh.count,4);
  assert.ok(Math.abs(read(0)[14]+.05)<1e-6);
  for(let i=1;i<=3;i++) {
    const e=read(i);
    assert.ok(Math.abs(e[12]-(i-2)*.32/3)<1e-6);
    assert.ok(Math.abs(e[14])<1e-6);
    assert.ok(e[8]>.08 && e[8]<.11);
  }
});

test('碎块避开近身镜头、落地后停止更新，过期回收和重建可复用', () => {
  const {blocks,mesh,read}=setup();
  const eye={x:0,y:1.6,z:-.55};
  for(let i=0;i<64;i++) blocks.emit(part,cut,dir,0,1.6,0,{...cell,floor:.25,eye});
  for(let frame=0;frame<120;frame++) {
    blocks.tick(1/60);
    for(let i=0;i<mesh.count;i++) assert.ok(read(i)[14]-eye.z>=.45-1e-6);
  }
  for(let i=0;i<mesh.count;i++) {
    const e=read(i);
    const bottom=e[13]-.5*(Math.abs(e[1])+Math.abs(e[5])+Math.abs(e[9]));
    assert.ok(Math.abs(bottom-.25)<1e-6);
  }
  const matrix=mesh.instanceMatrix.version, color=mesh.instanceColor.version;
  blocks.tick(.5);
  assert.equal(mesh.instanceMatrix.version,matrix);
  assert.equal(mesh.instanceColor.version,color);
  blocks.emit(part,cut,dir,1,1.6,0,cell);
  blocks.tick(0);
  assert.equal(mesh.count,65);
  assert.equal(read(64)[12],1);
  blocks.tick(13);
  assert.equal(mesh.count,0);
  assert.equal(blocks.count(),65);
  blocks.reset();
  assert.equal(blocks.count(),0);
  blocks.emit(part,cut,dir,-1,1.6,0,cell);
  blocks.tick(0);
  assert.equal(read(0)[12],-1);
});
