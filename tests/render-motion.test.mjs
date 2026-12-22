import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4,Scene,Vector3} from 'three/webgpu';
import {motionBindings} from '../src/game/rendering/motion.ts';
import {fragments} from '../src/game/rendering/fragments.ts';
import {modelView} from '../src/game/rendering/models.ts';

const box = {id:'test',material:'wood',x:0,y:1,z:0,width:.1,height:.1,depth:.1,color:0xff8844};
const body = () => ({matrix:new Matrix4(),boxes:[box]});

test('仅移动一个刚体时，只更新对应实例页的矩阵，不重写颜色或静止件',()=>{
  const scene = new Scene(), a = body(), b = body();
  const world = {generation:1,surfaceRevision:0,debris:new Set([a,b])};
  const motion = motionBindings(), pieces = fragments(scene,motion.track);
  assert.equal(motion.move(world),false);
  pieces.add(box,a.matrix);
  for (let i=0;i<127;i++) pieces.add({...box,x:i+1});
  pieces.add(box,b.matrix);
  pieces.flush();
  const [first,second] = scene.children;
  const versions = ()=>[first.instanceMatrix.version,second.instanceMatrix.version,
    first.instanceColor.version,second.instanceColor.version];
  const initial = versions();
  b.matrix.makeRotationY(.5).setPosition(2,3,-4);
  assert.equal(motion.move(world),true);
  initial[1]++;
  assert.deepEqual(versions(),initial);
  const matrix = new Matrix4();
  second.getMatrixAt(0,matrix);
  assert.deepEqual(new Vector3().setFromMatrixPosition(matrix).toArray(),[2,4,-4]);
  assert.equal(motion.move(world),true);
  assert.deepEqual(versions(),initial);

  // 数量不变也可能整件被替换，旧矩阵不可写入新页。
  world.debris.delete(a);
  world.debris.add(body());
  assert.equal(motion.move(world),false);
  pieces.add(box);
  pieces.flush();
  assert.equal(second.visible,false);
  a.matrix.makeTranslation(5,0,0);
  assert.equal(motion.move(world),true);
  first.getMatrixAt(0,matrix);
  assert.equal(matrix.elements[12],0);
  b.boxes = [{...box,width:.02}];
  assert.equal(motion.move(world),false);
  world.surfaceRevision++;
  assert.equal(motion.move(world),false);
  world.generation++;
  assert.equal(motion.move(world),false);
});

test('模型工坊只更新移动格，切掉固定格和移除动态件后释放旧页',()=>{
  const scene = new Scene(), d = body(), motion = motionBindings();
  const cell = {...box,grid:{group:'model',pitch:.1}};
  d.boxes = [{...cell,x:1}];
  const world = {generation:1,surfaceRevision:1,debris:new Set([d]),blueprint:{parts:[cell]},
    remnants:new Map(),missing:new Set(),get surfaces(){assert.fail('不应展开全场表面');}};
  const models = modelView(scene,world);
  const sync = ()=>{ if (!motion.move(world)) models(motion.track); };
  sync();
  const [page] = scene.children;
  const colors = page.geometry.getAttribute('cellColor');
  const version = colors.version;
  assert.equal(page.count,2);
  d.matrix.makeTranslation(3,0,0);
  sync();
  assert.equal(colors.version,version);
  const matrix = new Matrix4();
  page.getMatrixAt(1,matrix);
  assert.equal(matrix.elements[12],4);
  world.surfaceRevision++;
  world.missing.add(cell.id);
  sync();
  assert.equal(page.count,1);
  d.matrix.makeTranslation(4,0,0);
  sync();
  page.getMatrixAt(0,matrix);
  assert.equal(matrix.elements[12],5);
  world.debris.clear();
  sync();
  assert.equal(scene.children.length,0);
});
