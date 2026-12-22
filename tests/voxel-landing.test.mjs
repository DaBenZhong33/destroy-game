import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4, Scene, Vector3} from 'three/webgpu';
import {voxels} from '../src/game/effects/voxels.ts';

test('高处街景碎块采样路面，二楼室内和指定落点不受影响，停稳时面贴地', () => {
  const scene = new Scene();
  let samples = 0;
  const blocks = voxels(scene, x => {
    samples++;
    return x > 0 ? .15 : 0;
  });
  const list = [
    ['front/101/side', 'brick', 6, .15],
    ['prop/tree:1/top', 'wood', -6, 0],
    ['prop/car:taxi/door', 'metal', 6, .15],
    ['120/lobby/east', 'brick', -6, 3.95],
    ['prop/custom/panel', 'metal', 6, .64],
  ];
  for (const [id,material,x] of list) {
    const part = {id,material,kind:'fixture',color:0xaaaaaa};
    const cut = {x,y:5,z:2,radius:.3};
    const cell = {width:.1,height:.05,depth:.1};
    if (id==='prop/custom/panel') cell.floor=.64;
    blocks.emit(part,cut,new Vector3(0,0,1),x,5,2,cell);
  }
  assert.equal(samples,0);
  for (let i=0;i<240;i++) blocks.tick(1/60);
  assert.ok(samples>0);
  const mesh = scene.getObjectByName('破口散块'), matrix = new Matrix4();
  assert.equal(mesh.count,list.length);
  for (const [i,[id,,,floor]] of list.entries()) {
    mesh.getMatrixAt(i,matrix);
    const e=matrix.elements, heights=[Math.abs(e[1]),Math.abs(e[5]),Math.abs(e[9])];
    assert.equal(heights.filter(h=>h>1e-6).length,1,id);
    assert.ok(Math.abs(e[13]-.5*Math.max(...heights)-floor)<1e-6,id);
  }
  const before = samples;
  blocks.tick(.5);
  assert.equal(samples,before);
});
