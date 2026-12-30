import { test } from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { Matrix4, Vector3 } from 'three/webgpu';
import { createRubble } from '../src/game/physics/rubble.ts';
import { areaCut, chiselCut } from '../src/game/destruction/fracture.ts';

const wall = { id: 'wall', kind: 'wall', material: 'brick', color: 0x964c3c,
  x: -12, y: 2, z: 14, width: 4.4, height: 1.4, depth: .14 };
const still = new Vector3();
const ready = R.init();

async function setup(t, box = wall, scatter) {
  await ready;
  const physics = new R.World(still);
  t.after(() => physics.free());
  const debris = new Set();
  const rubble = createRubble({ blueprint: { parts: [box.kind === 'wall' ? wall : box] }, debris }, physics, () => {},scatter);
  const pose = new Matrix4().makeRotationY(.93).setPosition(-7, .7, -10);
  const piece = rubble.spawn([box], 2, still, still, pose);
  const dir = new Vector3(0, 0, 1).transformDirection(piece.matrix);
  const ray = offset => rubble.hit(new Vector3(wall.x + offset, wall.y, wall.z - 1).applyMatrix4(piece.matrix), dir, 2);
  return { rubble, debris, dir, ray, physics };
}

test('转动后的残墙按命中点凿深，读档仍能从原凹坑打通，不补回旧断口', async t => {
  // 撞击劈开后的边界不一定对齐体素网格。
  const { rubble, debris, dir, ray } = await setup(t, { ...wall, x: wall.x + .318, width: wall.width - .636 });
  const first = ray(.55), far = ray(-1.3);
  let count = 0;
  rubble.chisel(first, dir, false, (part, cut, x, y, z, cell) => {
    count++;
    assert.equal(part.id, wall.id);
    assert.equal(cell.matrix, first.piece.matrix);
    assert.ok(first.point.distanceTo(cut) < .001);
    assert.ok(first.point.distanceTo({ x, y, z }) < .5);
  });
  assert.ok(count > 0);
  assert.equal(debris.size, 1);
  const depth = ray(.55).distance;
  assert.ok(depth > first.distance + .01 && depth < first.distance + wall.depth);
  const saved = rubble.save();
  rubble.reset(saved);
  assert.ok(Math.abs(depth - ray(.55).distance) < 1e-5);
  assert.ok(Math.abs(far.distance - ray(-1.3).distance) < 1e-5);
  assert.equal(ray(-1.57), undefined);
  assert.ok(ray(-1.56));
  for (let i = 0; i < 5 && ray(.55); i++) rubble.chisel(ray(.55), dir, false, () => {});
  assert.equal(ray(.55), undefined);
  assert.ok(ray(-1.3));
});

test('脉冲打穿残墙后仅保留缺口两边的独立刚体', async t => {
  const { rubble, debris, dir, ray } = await setup(t);
  rubble.chisel(ray(0), dir, true, () => {});
  assert.equal(debris.size, 2);
  assert.equal(ray(0), undefined);
  assert.notEqual(ray(-1.9).piece, ray(1.9).piece);
  for (const d of debris) assert.equal(d.body.numColliders(), d.boxes.length);
});

test('旋转残墙的外角在包围球内，射线不超过工具长度', async t => {
  const { rubble, debris, dir } = await setup(t);
  const [piece] = debris;
  const origin = new Vector3(wall.x + 2.19, wall.y + .69, wall.z - 1).applyMatrix4(piece.matrix);
  assert.equal(rubble.hit(origin, dir, .92), undefined);
  const hit = rubble.hit(origin, dir.multiplyScalar(3), .94);
  assert.equal(hit.piece, piece);
  assert.ok(Math.abs(hit.point.distanceTo(origin) - .93) < 1e-5);
});

test('残骸砸中同一固定件按最高法向动能结算一次，轻触无伤害', async t => {
  const { physics, rubble } = await setup(t);
  rubble.reset();
  const events = new R.EventQueue(true);
  t.after(() => events.free());
  const floor = physics.createCollider(R.ColliderDesc.cuboid(8,.1,2).setTranslation(0,-.1,0));
  const drop = (x, width, speed) => rubble.spawn([
    { ...wall, x, y: .75, z: 0, width },
  ], 2, {x:0,y:-speed,z:0}, still);
  const tick = () => {
    rubble.before();
    physics.step(events);
    events.drainCollisionEvents((a,b,start) => {
      if (start && (a === floor.handle || b === floor.handle)) rubble.contact(a,b,'floor');
    });
    return rubble.after();
  };
  const heavy = drop(-3, 2, 0), light = drop(3, .5, 0), slow = drop(0, 1, 0);
  for (let i = 0; i < 6; i++) tick();
  for (const [d, y] of [[heavy, -5], [light, -6], [slow, -1]]) {
    d.body.setLinvel({x:0,y,z:0},true);
  }
  const strikes = Array.from({length: 12}, tick).flat();
  assert.equal(strikes.length, 1);
  assert.equal(strikes[0].id, 'floor');
  assert.equal(strikes[0].mass, heavy.body.mass());
  assert.ok(strikes[0].point[0] < -1 && strikes[0].speed > 4.5);
  assert.equal(rubble.stats.impacts, 2);
});

test('空中翻滚的整墙不会因经过固定帧数自行断裂', async t => {
  const {physics,rubble,debris} = await setup(t);
  rubble.reset();
  physics.gravity = {x:0,y:-9.81,z:0};
  const piece = rubble.spawn([{...wall,y:9}],0,{x:0,y:-3,z:0},{x:1.5,y:0,z:0});
  for (let i=0; i<40; i++) {
    rubble.before();
    physics.step();
    rubble.after();
  }
  assert.ok(debris.has(piece) && piece.worldCenter.y < 7);
  assert.equal(rubble.stats.splits,0);
});

test('实楼：超过旧全局上限时立面仍按碰撞断裂，装饰条不能把断口连回去',async t=>{
  const face={...wall,id:'front/b7-v1/e/0',kind:'fixture',role:'wall',x:0,y:1.6,z:0}
  const trim={...face,id:'front/b7-v1/e/1',role:'trim',y:2.35,height:.1}
  const {physics,rubble,debris}=await setup(t,face)
  rubble.reset()
  const events=new R.EventQueue(true)
  t.after(()=>events.free())
  const chair={...wall,kind:'furniture',width:.25,height:.35,depth:.25}
  for(let i=0;i<490;i++)rubble.spawn([{...chair,x:i+10}],0,still,still).body.sleep()
  physics.createCollider(R.ColliderDesc.cuboid(.1,.5,1).setTranslation(.8,-.5,0))
  const parent=rubble.spawn([face,trim],0,{x:0,y:-6,z:0},still)
  for(let i=0;i<30 && debris.has(parent);i++){
    rubble.before()
    physics.step(events)
    events.drainCollisionEvents((a,b,start)=>{if(start)rubble.contact(a,b,'support')})
    rubble.after()
  }
  const children=[...debris].filter(d=>d.boxes.some(b=>b.role==='wall'))
  assert.equal(children.length,2)
  assert(children.every(d=>d.level===1&&d.boxes.some(p=>p.role==='trim')))
  assert(Math.abs(children[0].mass+children[1].mass-parent.mass)<.001)
})

test('偏心撞击按接触处断裂，两片继承解算后的姿态与速度场', async t => {
  const {physics,rubble,debris} = await setup(t);
  rubble.reset();
  const events = new R.EventQueue(true);
  t.after(() => events.free());
  physics.createCollider(R.ColliderDesc.cuboid(.1,.5,1).setTranslation(.8,-.5,0));
  const parent = rubble.spawn([{...wall,x:0,y:1.6,z:0}],0,{x:0,y:-6,z:0},still);
  for (let i=0; i<30; i++) {
    rubble.before();
    physics.step(events);
    events.drainCollisionEvents((a,b,start) => { if (start) rubble.contact(a,b,'support'); });
    const center = new Vector3().copy(parent.body.worldCom());
    const v = new Vector3().copy(parent.body.linvel()), w = new Vector3().copy(parent.body.angvel());
    const [hit] = rubble.after();
    if (!hit) continue;
    assert.equal(debris.size,2);
    assert.equal(rubble.stats.splits,1);
    const local = new Vector3(...hit.point).applyMatrix4(parent.inverse);
    const [left,right] = [...debris];
    assert.ok(Math.abs(left.boxes[0].x + left.boxes[0].width/2 - local.x) <= .050001);
    assert.ok(Math.abs(left.mass + right.mass - parent.mass) < .001);
    for (const child of debris) {
      const expected = w.clone().cross(new Vector3().copy(child.body.worldCom()).sub(center)).add(v);
      assert.ok(expected.distanceTo(child.body.linvel()) < .0001);
      assert.ok(w.distanceTo(child.body.angvel()) < .0001);
      assert.ok(parent.matrix.elements.every((n,i)=> Math.abs(child.matrix.elements[i]-n)<.0001));
    }
    return;
  }
  assert.fail('未命中支点');
});

test('读档后移走一端支撑，楼板和上方堆叠件苏醒并绕另一端转动', async t => {
  const {physics,rubble,debris} = await setup(t);
  rubble.reset();
  physics.gravity = {x:0,y:-9.81,z:0};
  const support = x => physics.createCollider(R.ColliderDesc.cuboid(.12,.5,.6).setTranslation(x,.5,0));
  support(-1.4);
  const right = support(1.4);
  const slab = {...wall,kind:'floor',material:'concrete',x:0,y:1.09,z:0,width:4,height:.18,depth:1.2};
  rubble.spawn([slab],0,still,still);
  rubble.spawn([{...slab,y:1.27,width:.6}],0,still,still);
  const tick = () => {
    rubble.before();
    physics.step();
    rubble.after();
  };
  for (let i=0; i<100; i++) tick();
  assert.ok(rubble.stable());
  rubble.reset(rubble.save());
  const [floor,top] = debris;
  assert.ok(floor.body.isFixed() && top.body.isFixed());
  physics.removeCollider(right,true);
  rubble.wakeAt([{...slab,x:1.4,y:.5,width:.24,height:1}]);
  assert.ok(floor.body.isDynamic() && top.body.isDynamic());
  for (let i=0; i<23; i++) tick();
  assert.ok(floor.body.rotation().z < -.05 && top.worldCenter.y < 1.2);
});

test('移动支撑上暂时静止的残块不锁定，掉落和堆叠后可稳定存档', async t => {
  const {physics,rubble,debris} = await setup(t);
  rubble.reset();
  physics.gravity = {x:0,y:-9.81,z:0};
  physics.createCollider(R.ColliderDesc.cuboid(5,.1,5).setTranslation(0,-.1,0));
  const platform = physics.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0,2,0));
  physics.createCollider(R.ColliderDesc.cuboid(1,.1,1),platform);
  const block = {...wall,x:0,y:2.25,z:0,width:.9,height:.3,depth:.9};
  const falling = rubble.spawn([block],2,still,still);
  const tick = n => {
    for (let i=0; i<n; i++) {
      rubble.before();
      physics.step();
      rubble.after();
    }
  };
  tick(50);
  assert.ok(falling.body.isDynamic());
  physics.removeRigidBody(platform);
  tick(90);
  assert.ok(falling.worldCenter.y < .18);
  for (let i=1; i<6; i++) rubble.spawn([{...block,y:.15+i*.3}],2,still,still);
  tick(300);
  assert.equal(debris.size,6);
  assert.ok(rubble.stable() && falling.body.isFixed());
});

test('失托玻璃着地时接触处崩出小体素，余料存档后仍有碰撞体且不穿地', async t => {
  const glass = {...wall,kind:'fixture',material:'glass',x:0,y:2.4,z:0,width:1,height:.032,depth:1};
  const chips = [];
  const {physics,rubble,debris} = await setup(t,glass, (part,cut,dir,x,y,z,cell) => {
    assert.equal(part.material,'glass');
    assert.ok(cell.matrix && Math.abs(y) < .1);
    assert.ok(Math.max(cell.width,cell.height,cell.depth) < .11);
    chips.push(cell);
  });
  rubble.reset();
  physics.gravity = {x:0,y:-9.81,z:0};
  physics.createCollider(R.ColliderDesc.cuboid(3,.05,3).setTranslation(0,-.05,0));
  const events = new R.EventQueue(true);
  t.after(() => events.free());
  const original = rubble.spawn([glass],0,still,still);
  assert.ok(original.body.isCcdEnabled());
  for (let i=0; i<240; i++) {
    rubble.before();
    physics.step(events);
    events.drainCollisionEvents((a,b,start) => { if (start) rubble.contact(a,b); });
    rubble.after();
  }
  assert.equal(rubble.stats.splits,1);
  assert.ok(rubble.stable() && debris.size > 1 && chips.length === 0);
  const saved = rubble.save();
  assert.ok(saved.every(entry=>entry.material?.response==='glass'));
  rubble.reset(saved);
  const volume = b => b.width*b.height*b.depth;
  const all = [...debris].flatMap(d=>d.boxes);
  assert.ok(Math.abs(all.reduce((sum,b)=>sum+volume(b),0)-volume(glass)) < 1e-6);
  for (const piece of debris) {
    assert.equal(piece.body.numColliders(),piece.boxes.length);
    assert.equal(piece.level,1);
    assert.ok(piece.worldCenter.y > 0 && piece.worldCenter.y < .06);
    assert.equal(piece.material.response,'glass');
  }
});

test('旧档木板在击中处逐格减少，四级小木片也能拆到最后一格', async t => {
  const wood = {...wall,kind:'furniture',material:'wood',x:0,y:0,z:0,width:1,height:.11,depth:.08};
  const {rubble,debris} = await setup(t,wood);
  rubble.reset();
  rubble.spawn([wood],0,still,still);
  const dir = new Vector3(0,0,1);
  const ray = x=>rubble.hit(new Vector3(x,0,-1),dir,2);
  rubble.reset(rubble.save());
  let count = 0;
  rubble.chisel(ray(.42),dir,false,()=>count++);
  assert.ok(count > 1);
  assert.equal(debris.size,1);
  assert.equal(ray(.42),undefined);
  assert.ok(ray(-.42));
  rubble.reset();
  rubble.spawn([{...wood,width:.1,height:.08,depth:.04}],4,still,still);
  rubble.reset(rubble.save());
  count = 0;
  rubble.chisel(ray(0),dir,false,()=>count++,true);
  assert.equal(count,1);
  assert.equal(debris.size,0);
  assert.equal(ray(0),undefined);
});

test('多层多盒残骸十次恢复后位置、旋转、碰撞、阻尼及缺口保持不变', async t => {
  const {rubble,debris,physics} = await setup(t);
  rubble.reset();
  // 48 组独立堆叠，每块有左右两个碰撞盒，中间留空。
  const stack = Array.from({length:48*5},(_,i) => {
    const column = Math.floor(i/5), layer = i%5;
    const angle = .23 * (column%7);
    return {x:column%8*2,y:.1+layer*.2,z:Math.floor(column/8)*2,
      qx:0,qy:Math.sin(angle),qz:0,qw:Math.cos(angle),level:1,age:120,damped:true,
      boxes:[-.3,.3].map(x => ({id:wall.id,x,y:1,z:0,width:.35,height:.2,depth:.7}))};
  });
  const old = stack[0];
  delete old.age;
  delete old.damped;
  // 读档只信任原蓝图材质和保护属性。
  Object.assign(old.boxes[0],{material:'glass',protected:true});
  rubble.reset(stack);
  assert.equal([...debris][0].age,5);
  for (let round=0;round<10;round++) {
    rubble.reset(JSON.parse(JSON.stringify(rubble.save())));
    assert.equal(physics.bodies.len(),stack.length);
    assert.equal(physics.colliders.len(),stack.length*2);
    assert.ok(rubble.stable());
    const pieces = [...debris];
    for (const [i,d] of pieces.entries()) {
      const original = stack[i], q = d.body.rotation();
      assert.ok(d.worldCenter.distanceTo(original)<1e-5);
      assert.ok(Math.abs(q.y*original.qy+q.w*original.qw-1)<1e-5);
      assert.equal(d.body.numColliders(),2);
      if (i) assert.equal(d.body.linearDamping(),1.5);
      for (let j=0;j<2;j++) {
        assert.equal(d.boxes[j].material,wall.material);
        assert.ok(!d.boxes[j].protected);
        const p = new Vector3().copy(original.boxes[j]).applyMatrix4(d.matrix);
        const collider = d.body.collider(j);
        assert.ok(p.distanceTo(collider.translation())<1e-5);
        assert.ok(Math.abs(collider.halfExtents().x-.35*.493)<1e-6);
        if (i%5) {
          const contact = pieces[i-1].body.collider(j).contactCollider(collider,.01);
          assert.ok(contact && contact.normal1.y>.99);
        }
      }
    }
    const down = new Vector3(0,-1,0);
    assert.equal(rubble.hit(new Vector3(0,2,0),down,3),undefined);
    assert.equal(rubble.hit(new Vector3(.3,2,0),down,3).piece,pieces[4]);
  }
  rubble.wakeAt([{...wall,x:0,y:0,z:0,width:1,height:.1,depth:1}]);
  assert.equal([...debris].filter(d=>d.body.isDynamic()).length,5);
});

test('大堆叠只调整求解次数，休眠后还原，不删实体或改变时间步', async t=>{
  await ready;
  const physics=new R.World(still);
  t.after(()=>physics.free());
  physics.numSolverIterations=10;
  const dt=physics.timestep;
  const debris=new Set();
  const rubble=createRubble({blueprint:{parts:[wall]},debris},physics,()=>{});
  for (let i=0;i<250;i++) rubble.spawn([{...wall,x:i*3}],0,still,still);
  assert.ok(rubble.before());
  assert.equal(physics.numSolverIterations,4);
  for (const d of [...debris].slice(0,100)) d.body.sleep();
  assert.ok(rubble.before());
  assert.equal(physics.numSolverIterations,10);
  for (const d of debris) d.body.sleep();
  assert.equal(rubble.before(),false);
  assert.equal(physics.numSolverIterations,10);
  assert.equal(physics.timestep,dt);
  assert.equal(physics.bodies.len(),250);
  assert.equal(physics.colliders.len(),250);
});

test('复杂残墙按活跃碰撞盒分级求解，休眠逐级恢复', async t=>{
  await ready;
  const physics=new R.World(still);
  t.after(()=>physics.free());
  physics.numSolverIterations=10;
  const debris=new Set();
  const rubble=createRubble({blueprint:{parts:[wall]},debris},physics,()=>{});
  for (let i=0;i<50;i++) {
    const boxes=Array.from({length:10},(_,j)=>({...wall,width:.1,x:i*2+j*.1}));
    rubble.spawn(boxes,0,still,still);
  }
  const pieces=[...debris];
  for (const [sleeping,iterations] of [[0,4],[10,6],[20,10]]) {
    for (const d of pieces.slice(0,sleeping)) d.body.sleep();
    assert.ok(rubble.before());
    assert.equal(physics.numSolverIterations,iterations);
    assert.equal(physics.colliders.len(),500);
  }
});

test('第 120 步仍被抓持的残骸释放后也能保存阻尼', async t=>{
  const {rubble,debris}=await setup(t);
  const [piece]=debris;
  rubble.grab(piece);
  for (let i=0;i<120;i++) rubble.after();
  rubble.release();
  assert.equal(piece.body.linearDamping(),1.5);
  assert.equal(piece.body.angularDamping(),3);
  assert.equal(rubble.save()[0].damped,true);
});

test('混合材质残骸按每个子件调节锤击和共振，受保护件不参与切割', async t => {
  const {physics} = await setup(t);
  const pieces = ['wood','metal','glass'].map((material,i)=>({...wall,
    id:material,kind:'furniture',material,x:(i-1)*.1,y:0,z:0,width:.1,height:.3,depth:.1,protected:i===2}));
  const debris = new Set();
  const rubble = createRubble({blueprint:{parts:pieces},debris},physics,()=>{});
  const dir = new Vector3(0,0,1);
  const ray = x => rubble.hit(new Vector3(x,0,-1),dir,2);
  for (const area of [false,true]) {
    rubble.reset();
    const original = rubble.spawn(pieces,0,still,still);
    rubble.chisel(ray(.1),dir,area,()=>assert.fail('保护件不可破坏'));
    assert.ok(debris.has(original));
    const hit = ray(-.051), cuts = new Map();
    rubble.chisel(hit,dir,area,(b,cut)=>cuts.set(b.material,cut));
    assert.deepEqual(new Set(cuts.keys()),new Set(['wood','metal']));
    assert.equal(ray(.1).box.protected,true);
    for (const p of pieces.slice(0,2)) {
      const expected = area ? areaCut(p,hit.point) : chiselCut(p,hit.point,dir);
      const actual = cuts.get(p.material);
      assert.equal(actual.radius,expected.radius);
      assert.equal(actual.depth,expected.depth);
      assert.equal(actual.axis,expected.axis);
    }
  }
});

test('锤击旋转金属片侧面，在进深不足时至少挖掉一格', async t => {
  const sheet = {...wall,kind:'fixture',material:'metal',width:.1,height:.3,depth:.24};
  const {rubble,dir,ray} = await setup(t,sheet);
  const hit = ray(.025);
  let count = 0;
  rubble.chisel(hit,dir,false,()=>count++);
  assert.ok(count >= 1);
  assert.ok(ray(.025).distance > hit.distance+.1);
});

test('钢梁低速、屈服、互撞断裂和断后精凿共用实体盒',async t=>{
  const beam={...wall,id:'front/b7-v1/beam/0',kind:'fixture',role:'beam',material:'metal',
    x:0,y:.32,z:0,width:4,height:.4,depth:.4}
  const {physics,rubble,debris}=await setup(t,beam)
  const events=new R.EventQueue(true)
  t.after(()=>events.free())
  physics.createCollider(R.ColliderDesc.cuboid(5,.5,1).setTranslation(0,-.5,0))
  for(const speed of [5,14,27]){
    rubble.reset()
    const mutual=speed===27
    const parent=rubble.spawn([{...beam,y:(mutual?1.4:.2)+speed*.12}],0,{x:0,y:-speed,z:0},still)
    if(mutual) rubble.spawn([{...beam,y:1}],0,still,still)
    for(let i=0;i<12;i++){
      rubble.before()
      physics.step(events)
      events.drainCollisionEvents((a,b,start)=>{if(start) rubble.contact(a,b,mutual?undefined:'road')})
      rubble.after()
      if(!debris.has(parent)) break
    }
    const [d]=debris
    if(speed===5){assert.equal(d,parent);assert(!d.material.bend);continue}
    assert(d.material.bend?.yielded,JSON.stringify({speed,stats:rubble.stats,state:d.material}))
    assert.equal(d.material.bend.broken,mutual)
    assert.equal(debris.size,mutual?4:1)
    if(!mutual) assert(Math.abs(d.boxes[0].y-d.boxes[20].y)>.15)
    for(const part of debris){
      assert.equal(part.body.numColliders(),part.boxes.length)
      for(const {box,collider} of part.colliders){
        const center=new Vector3().copy(box).applyMatrix4(part.matrix)
        assert(center.distanceTo(collider.translation())<.0001)
      }
    }
    const box=d.boxes[0]
    const dir=new Vector3(0,0,1).transformDirection(d.matrix)
    const from=new Vector3().copy(box).applyMatrix4(d.matrix).addScaledVector(dir,-1)
    const hit=rubble.hit(from,dir,2)
    assert(hit && debris.has(hit.piece))
    assert.equal(hit.piece.material.bend.broken,mutual)
    if(!mutual) assert.equal(hit.piece,d)
    let chips=0
    rubble.chisel(hit,dir,true,()=>chips++)
    assert(chips>0)
  }
})
