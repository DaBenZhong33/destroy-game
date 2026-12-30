import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three/webgpu';
import { voxelize } from '../src/game/engine/voxelize.ts';

const material = color => new T.MeshBasicMaterial({ color });
const box = (w=1,h=1,d=1,color=0x785433) => new T.Mesh(new T.BoxGeometry(w,h,d), material(color));
const bake = (root, overrides={}) => voxelize(root, {
  name:'样件', pitch:.1, length:1, solid:true, foundation:false,
  resolve: (_, mat) => ({material:'wood', color:mat.color.getHex()}), ...overrides,
});
function unpack({size:[width,height,depth],boxes}) {
  const cells = new Map();
  for (const b of boxes) {
    assert.ok([b.x,b.y,b.z,b.w,b.h,b.d].every(Number.isInteger));
    assert.ok(Math.min(b.x,b.y,b.z) >= 0 && Math.min(b.w,b.h,b.d) > 0);
    assert.ok(b.x+b.w <= width && b.y+b.h <= height && b.z+b.d <= depth);
    for (let x=b.x; x<b.x+b.w; x++) for (let y=b.y; y<b.y+b.h; y++) for (let z=b.z; z<b.z+b.d; z++) {
      const key = [x,y,z].join();
      assert.ok(!cells.has(key), '盒子重叠：'+key);
      cells.set(key, b);
    }
  }
  return cells;
}

test('立方体实心合并成一盒，空心仅留单格外壳，锚定只分离最下层', () => {
  const mesh = box();
  assert.equal(unpack(bake(mesh,{solid:false})).size, 1000-8**3);
  const asset = bake(mesh);
  assert.deepEqual(asset.size,[10,10,10]);
  assert.equal(asset.boxes.length,1);
  assert.equal(unpack(asset).size,1000);
  const anchored = bake(mesh,{foundation:true});
  assert.equal(anchored.boxes.length,2);
  const [base,top] = anchored.boxes;
  assert.ok(base.anchor && !base.protected && base.h===1);
  assert.ok(!top.anchor && top.y===1 && top.h===9);
  assert.deepEqual(bake(mesh,{length:6}).size,[60,60,60]);
});

test('父级旋转、非均匀缩放、负比例及贴合的不同材质不丢失，保护与锚定互相独立', () => {
  const root = new T.Group(), group = new T.Group();
  const left = box(1,1,1,0xff0000), right = box(1,1,1,0x0011cc);
  right.position.x = 1;
  group.add(left, right);
  group.scale.set(-2,1,1);
  root.add(group);
  root.rotation.y = Math.PI/2;
  root.position.set(-31,9,1);
  const options = { length:2, resolve:(mesh,mat) => mesh === left ?
    { material:'metal', color:mat.color.getHex(), protected:true } :
    { material:'brick', color:mat.color.getHex(), anchor:true } };
  const asset = bake(root, options);
  assert.deepEqual(asset.size,[5,5,20]);
  assert.deepEqual(bake(root, options), asset);
  assert.equal(unpack(asset).size,500);
  assert.equal(asset.boxes.length,2);
  const [a,b] = asset.boxes;
  assert.ok(a.protected && !a.anchor && b.anchor && !b.protected);
  assert.deepEqual([a.d,a.color,a.material,b.d,b.color,b.material],[10,0xff0000,'metal',10,0x0011cc,'brick']);
});

test('按材质组保留六面颜色，隐藏面或缺失面不会自动封口', () => {
  const mesh = box();
  mesh.material = Array.from({length:6}, (_,i) => material(0x446688 + i));
  const full = unpack(bake(mesh));
  const sides = ['9,5,5','0,5,5','5,9,5','5,0,5','5,5,9','5,5,0'];
  assert.deepEqual(sides.map(key=>full.get(key).color),mesh.material.map(m=>m.color.getHex()));
  mesh.material[4].visible = false;
  assert.ok(!unpack(bake(mesh)).has('5,5,5'));
  mesh.material[4].visible = true;
  mesh.geometry.setDrawRange(0,30);
  assert.ok(!unpack(bake(mesh)).has('5,5,5'));
});

test('零厚度板、斜三角形和隐藏子树使用真实表面而非包围盒', () => {
  const root = new T.Group();
  const plane = new T.Mesh(new T.PlaneGeometry(2,1).toNonIndexed(), material(0x222222));
  const invisible = box(100,100,100);
  invisible.visible = false;
  root.add(plane,invisible);
  assert.deepEqual(bake(root).size,[10,5,1]);
  assert.equal(unpack(bake(root)).size,50);
  plane.geometry.setDrawRange(0,3);
  plane.rotation.y = Math.PI/4;
  const cells = unpack(bake(root));
  assert.ok(cells.size>20 && cells.size<170);
  assert.ok(!cells.has('0,0,0'));
});

test('四块拼接围成一格宽的贯穿孔，内部填充不会堵塞通道', () => {
  const root = new T.Group();
  for (const side of [-1,1]) {
    const wall = box(5,11,4), panel = box(1,4,4);
    wall.position.x = side*3;
    panel.position.y = side*3.5;
    root.add(wall,panel);
  }
  const cells = unpack(bake(root,{length:1.1}));
  assert.equal(cells.size,(11*11-3)*4);
  for (let z=0; z<4; z++) assert.ok(!cells.has('5,5,'+z));
});

test('实例网格按各自姿态转换，保留中间间隙', () => {
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), material(0x332211), 2);
  mesh.setMatrixAt(1,new T.Matrix4().makeTranslation(2,0,0));
  const asset = bake(mesh,{length:1.8});
  assert.deepEqual(asset.size,[18,6,6]);
  assert.equal(unpack(asset).size,432);
  assert.equal(asset.boxes.length,2);
});

test('拒绝无效尺寸、空场景和异常密集重叠的面，不返回部分结果', () => {
  assert.throws(()=>bake(new T.Group()),/三角面/);
  for (const pitch of [0,.15,.2]) assert.throws(()=>bake(box(),{pitch}),/精度/);
  assert.throws(()=>bake(box(),{length:Infinity}),/尺寸/);
  const repeated = new T.InstancedMesh(new T.BoxGeometry(), material(0x111111), 21000);
  assert.throws(()=>bake(repeated),/复杂/);
});

test('超过合并盒预算时给出明确提示，不会截断散布的薄片', () => {
  const vertices = [];
  for (let x=0; x<34; x+=2) for (let y=0; y<34; y+=2) for (let z=0; z<34; z+=2) {
    vertices.push(x,y,z, x+.2,y,z, x,y+.2,z);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  const mesh = new T.Mesh(geometry,material(0xacacac));
  assert.throws(()=>bake(mesh,{length:3.3,solid:false}),/4500/);
});
