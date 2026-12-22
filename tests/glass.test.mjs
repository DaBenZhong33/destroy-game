import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4, Scene, Vector3} from 'three/webgpu';
import {voxels} from '../src/game/effects/voxels.ts';
import {carve,chiselCut} from '../src/game/destruction/fracture.ts';

test('正窗、侧窗和棚顶逐格发射与切口一致的玻璃方块，重建清空', () => {
  const scene=new Scene(), blocks=voxels(scene);
  const mesh=scene.getObjectByName('破口散块'), matrix=new Matrix4();
  const pane={id:'shell/pane',material:'glass',kind:'fixture',color:0xb7e6eb,x:0,y:2,z:0,width:2,height:2,depth:2};
  for (const [axis,dim] of [['z','depth'],['x','width'],['y','height']]) {
    const part={...pane,[dim]:.04}, dir=new Vector3();
    dir[axis]=1;
    const hit=new Vector3(.05,2.05,.05);
    hit[axis]=part[axis]-.02;
    const cut=chiselCut(part,hit,dir,true);
    const rest=carve(part,[cut],.1,(x,y,z,cell)=>blocks.emit(part,cut,dir,x,y,z,cell));
    blocks.tick(0);
    assert.equal(mesh.count,1);
    assert.equal(mesh.geometry.type,'BoxGeometry');
    mesh.getMatrixAt(0,matrix);
    const center=new Vector3().setFromMatrixPosition(matrix);
    assert.ok(Math.abs(center[axis]-part[axis])<1e-6);
    assert.ok(!rest.some(b=>Math.abs(b.x-center.x)<b.width/2 && Math.abs(b.y-center.y)<b.height/2 &&
      Math.abs(b.z-center.z)<b.depth/2));
    blocks.reset();
    assert.equal(mesh.count,0);
  }
});
