import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4,Scene,Texture,Vector3} from 'three/webgpu';
import {Attachments,Blocks,Front} from '../src/game/assets/facadeGeometry.ts';
import {carve} from '../src/game/destruction/fracture.ts';
import {separate} from '../src/game/destruction/connectivity.ts';
import {fragments} from '../src/game/rendering/fragments.ts';
import {sourceSlice} from '../src/game/world/awning.ts';

function awning(dx,dz) {
  const mounts = new Attachments(), batch = new Blocks(mounts);
  const front = new Front(batch,0,0,dx,dz);
  front.mount(.5,2.716,()=>{
    front.box(.5,2.566,.61,.32,.057,1.11,0x125037,0,.31);
    front.box(.5,2.303,1.133,.32,.205,.055,0x125037);
    front.box(.5,2.2,1.132,.32,.048,.066,0xd2b67c);
  });
  const scene = new Scene();
  batch.finish(scene,new Texture());
  return {panel:mounts.fixtures[0],scene};
}

test('四个朝向的雨棚切削后，斜布、垂布和包边均不超出各自原始模型',()=>{
  for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const {panel,scene} = awning(dx,dz);
    const original = scene.children[0], pieces = fragments(scene);
    const {x,y,z} = panel.profile.at(-2);
    const boxes = carve(panel,[{x,y,z,radius:.1,depth:.18,axis:dx?'z':'x'}]);
    assert.ok(!boxes.includes(panel.profile.at(-2)));
    assert.ok(boxes.some(b=>b.slope) && boxes.some(b=>b.color===0xd2b67c));
    assert.equal(separate(panel,boxes).loose.length,0);
    for (const b of boxes) pieces.add(b);
    pieces.flush();
    const mesh = scene.getObjectByName('体素残件');
    const basis = new Matrix4(), result = new Matrix4();
    boxes.forEach((b,i)=>{
      const source = sourceSlice(panel,b);
      assert.notEqual(source,panel);
      assert.deepEqual(source.slope,b.slope);
      assert.equal(source.color,b.color);
      original.getMatrixAt(b.slope ? 0 : b.color===0xd2b67c ? 2 : 1,basis);
      mesh.getMatrixAt(i,result);
      result.premultiply(basis.invert());
      for (const x of [-.5,.5]) for (const y of [-.5,.5]) for (const z of [-.5,.5]) {
        const point = new Vector3(x,y,z).applyMatrix4(result);
        assert.ok(point.toArray().every(v=>Math.abs(v)<=.50001));
      }
    });
  }
});

test('切断雨棚中部后，靠墙一端保持固定，垂布和包边随外段脱落',()=>{
  const {panel} = awning(1,0);
  const {x,y,z} = panel.profile[5];
  const cut = {x,y,z,radius:.24,depth:.1,axis:'y'};
  const {fixed,loose} = separate(panel,carve(panel,[cut]));
  assert.ok(fixed.length && fixed.every(b=>b.z<z));
  assert.equal(loose.length,1);
  assert.ok(loose[0].every(b=>b.z>z));
  assert.ok(loose[0].some(b=>b.color===0xd2b67c));
});
