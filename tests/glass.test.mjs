import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4, Scene, Vector3} from 'three/webgpu';
import {glassShards} from '../src/game/effects/glass.ts';

const pane = {x:-14, y:1.5, z:7.76, width:1.6, height:2, depth:.04, color:0xb7e6eb};

function setup() {
  const scene = new Scene();
  const glass = glassShards(scene);
  const mesh = scene.children[0];
  const matrix = new Matrix4();
  function triangles() {
    return Array.from({length:mesh.count}, (_,i) => {
      mesh.getMatrixAt(i,matrix);
      return [0,1,2].map(k => new Vector3().fromBufferAttribute(mesh.geometry.attributes.position,k).applyMatrix4(matrix));
    });
  }
  return {glass,mesh,triangles};
}

test('正窗、侧窗和雨棚从击中位置放射分裂，窗角命中也保留总面积', () => {
  const {glass,triangles} = setup();
  for (const [part, point] of [
    [pane, [-13.6,1.8,7.76]],
    [{...pane,width:.04,depth:1.6}, [-14,1.2,8]],
    [{...pane,height:.04,depth:2}, [-14,1.5,7.5]],
    [pane, [-14.8,2.5,7.76]],
  ]) {
    glass.reset();
    glass.split(part,point);
    glass.tick(0);
    const pieces = triangles();
    const hit = new Vector3(...point);
    assert.ok(pieces.filter(t => t.some(v => v.distanceTo(hit)<1e-5)).length >= 4);
    const areas = pieces.map(([a,b,c]) => b.sub(a).cross(c.sub(a)).length()/2);
    assert.ok(Math.abs(areas.reduce((sum,v) => sum+v,0)-3.2)<1e-5);
    assert.ok(Math.max(...areas)>Math.min(...areas)*5);
  }
});

test('碎片在二层室内与街面分开落平，停稳后不重传，寿命和重建清空实例', () => {
  const {glass,mesh,triangles} = setup();
  for (const [z,floor] of [[14,3.95],[2,.15]]) {
    glass.split({...pane,y:5.4,z},[pane.x,5.4,z]);
    for (let i=0;i<135;i++) glass.tick(1/60);
    assert.ok(mesh.count>0);
    for (const [a,b,c] of triangles()) {
      assert.ok(a.y>floor && a.y<floor+.01);
      assert.ok(Math.abs(a.y-b.y)<1e-6 && Math.abs(a.y-c.y)<1e-6);
    }
    const version = mesh.instanceMatrix.version;
    glass.tick(.05);
    assert.equal(mesh.instanceMatrix.version,version);
    glass.tick(4);
    assert.equal(mesh.count,0);
  }
  for (let i=0;i<10;i++) glass.split(pane,[pane.x,pane.y,pane.z]);
  glass.tick(.1);
  assert.equal(mesh.count,mesh.instanceMatrix.count);
  glass.reset();
  glass.tick(.1);
  assert.equal(mesh.count,0);
});
