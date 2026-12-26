import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Scene, Raycaster, Vector3, Matrix4, BoxGeometry} from 'three/webgpu';
import {fragments} from '../src/game/rendering/fragments.ts';
import {district} from '../src/game/city/district.ts';
import {sampleDistrict} from '../src/game/city/sample.ts';
import {streetSegments} from '../src/game/city/streetSegments.ts';
import {streetLayout,exampleOverrides} from '../src/game/city/streetLayout.ts';
import {shopDoors} from '../src/game/city/streetLayout.ts';
import {locomotion} from '../src/game/gameplay/locomotion.ts';
import {sampleFacade} from '../src/game/city/sampleFacade.ts';
import {Blocks} from '../src/game/assets/facadeGeometry.ts';
import {frontage} from '../src/game/world/frontage.ts';
import {Texture} from 'three/webgpu';
import raw from '../src/game/city/orchard.json' with {type:'json'};
import {buildStreets, roadView} from '../src/game/city/streets.ts';
import {buildParked} from '../src/game/assets/parked.ts';
import {buildTrees} from '../src/game/assets/trees.ts';
import {assemblies, unanchored} from '../src/game/destruction/assemblies.ts';
import {cast} from '../src/game/destruction/damage.ts';
import {carve,chiselCut} from '../src/game/destruction/fracture.ts';
import {roofTower} from '../src/game/world/tower.ts';
import {separate} from '../src/game/destruction/connectivity.ts';

// 保留实际几何和实例矩阵；单元测试跳过画布贴图绘制。
function street(city=district(raw),layout) {
  const scene = new Scene(), props = [];
  const noop = () => {};
  globalThis.document = {createElement() {
    const canvas = {getContext: () => ctx};
    const ctx = new Proxy({canvas, createImageData: () => ({data: []})}, {
      get: (target, key) => target[key] ?? noop,
    });
    return canvas;
  }};
  try {
    const objects = [...buildStreets(scene,city,props,layout), ...buildParked(scene,props,layout), ...buildTrees(scene,props,layout)];
    return {scene, objects, props, groups: assemblies(props)};
  } finally {
    delete globalThis.document;
  }
}
const {scene, objects, props, groups} = street();

test('样本两种布局：每组有实体和承托，定制不改变其他路段的树枝和子件',()=>{
  const {city,plans}=sampleDistrict(raw), fixed=new Blocks(), layer=frontage();
  for(const b of city.buildings) if(plans.has(b.id))sampleFacade(fixed,layer,b,plans.get(b.id));
  const {fronts}=layer.finish(new Scene(),new Texture(),new Texture());
  const outputs=[undefined,exampleOverrides].map(rules=>{
    const layout=streetLayout(city,streetSegments(plans),fronts,rules);
    const {objects,groups,props}=street(city,layout);
    const walk=locomotion(city,objects,[...props,...fronts]);
    const doors=shopDoors(fronts);
    assert.equal(doors.length,33);
    for(const door of doors){
      const alongX=door.width>door.depth, side=Math.sign(alongX?door.z:door.x);
      const x=alongX?door.x:door.x-side*1.6, z=alongX?door.z-side*1.6:door.z;
      const player={x,z,y:.15,yaw:Math.atan2(x-door.x,z-door.z),vy:0,grounded:true};
      if(!walk.safe(player)) player.y=0;
      assert(walk.safe(player),door.id);
      for(let i=0;i<20;i++) walk(player,0,1,.05,false,1/60);
      assert(Math.hypot(player.x-door.x,player.z-door.z)<.65 && walk.safe(player),door.id);
    }
    assert.equal(new Set(props.map(p=>p.id)).size,props.length);
    assert.equal(objects.length,layout.length+4);
    for(const {id} of objects){
      const key='prop/'+id,parts=groups.get(key);
      assert(parts?.length>1,id);
      assert.equal(unanchored(key,parts).length,0,id);
    }
    return props.filter(p=>/:[or]\+:/.test(p.id));
  });
  assert.deepEqual(...outputs);
});

test('水塔支架留空，第一次精凿只减少一格，屋顶与背面不变',()=>{
  const p=roofTower(), dir={x:0,y:0,z:1}, ray=(x,y)=>cast(p.profile,new Set(),{x,y,z:p.z-2},dir,4);
  assert.equal(ray(p.x,8.5),undefined);
  assert.ok(ray(p.x+.86,8.5));
  const hit=ray(p.x+.14,9.5);
  const cut=chiselCut(p,hit.point,dir,true,hit.part);
  const removed=[];
  const boxes=carve(p,[cut],.1,(x,y,z,cell)=>removed.push(cell));
  assert.equal(removed.length,1);
  assert.deepEqual(separate(p,boxes).loose,[]);
  const volume=list=>list.reduce((sum,b)=>sum+b.width*b.height*b.depth,0);
  assert.ok(Math.abs(volume(p.profile)-volume(boxes)-volume(removed))<1e-7);
  assert.ok(p.profile.filter(b=>b!==hit.part).every(b=>boxes.includes(b)));
  assert.equal(separate(p,p.profile.filter(b=>!b.anchor)).fixed.length,0);
});

test('街具、树木和车辆首帧与切削后直接绘制实心盒，未损部件不换形',()=>{
  const stage = new Scene(), view = fragments(stage);
  const parts = props.filter(p=>p.id.startsWith('prop/'));
  const world = {missing:new Set(),remnants:new Map()};
  const signature = values=>values.map(n=>n.toFixed(5)).join(':');
  function check() {
    view.street(parts,world,new Set());
    view.flush();
    const actual=[], matrix=new Matrix4();
    for (const mesh of stage.children) {
      assert.ok(mesh.geometry instanceof BoxGeometry);
      for (let i=0;i<mesh.count;i++) {
        mesh.getMatrixAt(i,matrix);
        const e=matrix.elements;
        actual.push(signature([e[12],e[13],e[14],e[0],e[5],e[10]]));
      }
    }
    const expected=parts.flatMap(p=>world.remnants.get(p.id) ?? [p])
      .map(b=>signature([b.x,b.y,b.z,b.width,b.height,b.depth].map(Math.fround)));
    assert.deepEqual(actual.sort(),expected.sort());
  }
  check();
  for (const key of ['prop/car:taxi','prop/tree:','prop/hydrant']) {
    const p=parts.find(b=>b.id.startsWith(key) && b.height>.25);
    const cut=carve(p,[{x:p.x,y:p.y,z:p.z,radius:.12,depth:.08}]);
    assert.notEqual(cut[0],p);
    world.remnants.set(p.id,cut);
    check();
  }
});

test('近景街具都有落地的实体，子件编号唯一', () => {
  assert.equal(new Set(props.map(p => p.id)).size, props.length);
  assert.ok(props.every(p => p.kind === 'fixture' && Math.min(p.width,p.height,p.depth) > 0));
  for (const {id, x, z} of objects) {
    if (Math.max(Math.abs(x), Math.abs(z)) > 42) continue;
    const key = 'prop/' + id, boxes = groups.get(key);
    assert.ok(boxes?.length > 1, id);
    assert.equal(unanchored(key, boxes).length, 0, id);
  }
});

test('横断灯柱或树干只释放上半部，路牌和树冠不悬空', () => {
  for (const [id, boxes] of groups) {
    if (!/^prop\/(tree|pole):/.test(id)) continue;
    const trunk = boxes.find(b => Math.abs(b.y - 1.45) <= b.height/2);
    const cut = {x: trunk.x, y: 1.45, z: trunk.z, radius: .45};
    const carved = boxes.flatMap(b => carve(b, [cut]));
    const falling = unanchored(id, carved).flat();
    assert.ok(falling.length > 1 && falling.length < carved.length, id);
    assert.ok(falling.every(b => b.y > 1.45), id);
    assert.ok(carved.every(b => b.y < 1.45 || falling.includes(b)), id);
  }
});

test('两种停车朝向都能在击穿车窗后射中另一侧车窗', () => {
  for (const {id, x, z} of objects.filter(o => o.id.startsWith('car:'))) {
    const upright = id === 'car:suv', dx = upright ? 1 : 0, dz = upright ? 0 : 1;
    const eye = {x: x - 2*dx - .48*dz, y: 1.22, z: z - 2*dz - .48*dx};
    const boxes = groups.get('prop/' + id);
    const hit = missing => cast(boxes, missing, eye, {x: dx, y: 0, z: dz}, 3);
    const front = hit(new Set()), back = hit(new Set([front.part.id]));
    assert.equal(front.part.material, 'glass');
    assert.equal(back.part.material, 'glass');
    assert.ok(back.distance - front.distance > 1.4);
  }
});

test('可拆路面铺满街道，不与首层和门槛重叠，井盖、标线和格栅随切口及重建同步', () => {
  const tiles = props.filter(p => p.id.startsWith('road/'));
  const area = tiles.reduce((sum,p) => sum + p.width*p.depth,0);
  assert.ok(Math.abs(area - (84*18*2 - 18*18 - 15*(9-6.98) - (9-7.65)*(19.7-9))) < 1e-6);
  assert.ok(tiles.every(p => Math.abs(p.y-p.height/2+.3)<1e-6));
  const down = {x:0,y:-1,z:0};
  for (const z of [7.2,8.5]) assert.equal(cast(tiles,new Set(),{x:-15,y:2,z},down,3),undefined);
  const world = {blueprint:{parts:tiles},missing:new Set(),remnants:new Map()};
  const sync = roadView(scene,world);
  sync();
  for (const [name,x,z] of [['井盖',1.9,-1.3],['地面标线',10.9,.2],['树池与铸铁格栅',-14.5,-3.97]]) {
    const decal = scene.getObjectByName(name);
    const ray = new Raycaster(new Vector3(x,2,z),new Vector3(0,-1,0));
    const visible = () => ray.intersectObject(decal).length > 0;
    assert.equal(visible(),true,name);
    for (const p of tiles) {
      const boxes = carve(p,[{x,y:.05,z,radius:.33}]);
      if (boxes[0] !== p) world.remnants.set(p.id,boxes);
    }
    sync();
    assert.equal(visible(),false,name);
    world.remnants.clear();
    sync();
    assert.equal(visible(),true,name);
  }
});
