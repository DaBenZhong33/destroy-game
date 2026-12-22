import { test } from 'node:test';
import assert from 'node:assert/strict';
import {Matrix4,Quaternion,Vector3} from 'three/webgpu';
import { createSignPhysics } from '../src/game/physics/sign.ts';
import { createRubble } from '../src/game/physics/rubble.ts';
import { bladePart } from '../src/game/world/blade.ts';
import { bedrock } from '../src/game/destruction/assemblies.ts';
import { inStreet } from '../src/game/gameplay/walk.ts';
import { buildApartment } from '../src/game/world/apartment.ts';
import { buildShell } from '../src/game/world/shell.ts';

const parts = [...buildApartment(), ...buildShell()];
// 单独搭建可撤掉的玻璃支撑，街区里不再有这块水平玻璃。
const glass = {id:'test/glass',kind:'fixture',material:'glass',color:0xb7e6eb,
  x:-8.28,y:2.76,z:6.68,width:1.52,height:.04,depth:1.8};
const still = { x: 0, y: 0, z: 0 };

async function setup(t,fixtures=[]) {
  const sim = await createSignPhysics([...parts,...fixtures], []);
  t.after(() => sim.dispose());
  const tick = (n, target) => Array.from({ length: n }, () => sim.step(target)).flat();
  return { sim, tick };
}

test('侧招轻放玻璃不致损，失去支撑后唤醒，再次抓取可移至路面', async t => {
  const { sim, tick } = await setup(t,[glass]);
  sim.grab();
  assert.equal(sim.snapshot().held, true);
  assert.deepEqual(tick(60, { ...glass, y: 3.775 }), []);
  sim.release(still);
  assert.deepEqual(tick(300), []);
  assert.equal(sim.snapshot().sleeping, true);
  assert.ok(Math.abs(sim.snapshot().y - 3.76) < .01);
  sim.remove(glass.id);
  assert.equal(sim.snapshot().sleeping, false);
  assert.deepEqual(tick(600).map(hit => hit.id), ['shell/threshold']);
  assert.ok(sim.snapshot().y < 1.15);
  assert.equal(sim.snapshot().sleeping, true);
  sim.grab();
  tick(100, { x: -8, y: 1.45, z: 1 });
  assert.ok(Math.abs(sim.snapshot().z - 1) < .01);
  sim.release(still);
  tick(600);
  assert.ok(sim.snapshot().sleeping && sim.snapshot().y <= .99);
});

test('原位重落、快速撞击都仅结算一次，重建复原挂点与玻璃', async t => {
  const { sim, tick } = await setup(t,[glass]);
  const initial = sim.snapshot();
  for (const vy of [0, -28]) {
    sim.grab();
    sim.release({ ...still, y: vy });
    const hits = tick(600);
    assert.deepEqual(hits.map(hit => hit.id), [glass.id]);
    assert.ok(hits[0].speed > Math.max(3, -vy));
    sim.remove(glass.id);
    sim.restore(initial, new Set());
    assert.deepEqual(sim.snapshot(), initial);
    assert.deepEqual(tick(10), []);
  }
});

test('侧招落空不误伤，静止快照恢复不重演碰撞，外墙没有多余的玻璃支撑', async t => {
  const { sim, tick } = await setup(t);
  const initial = sim.snapshot();
  sim.grab();
  tick(80, { x: -8.02, y: 4.5, z: 2 });
  sim.release(still);
  assert.deepEqual(tick(600), []);
  const saved = sim.snapshot();
  assert.ok(saved.sleeping && saved.detached && !saved.held);
  sim.restore(initial, new Set());
  sim.grab();
  sim.release(still);
  assert.deepEqual(tick(600).map(hit => hit.id), ['shell/threshold']);
  assert.ok(sim.snapshot().y < 1.15);
  sim.restore(JSON.parse(JSON.stringify(saved)), new Set());
  assert.deepEqual(tick(120), []);
  for (const key of ['x', 'y', 'z', 'qx', 'qy', 'qz', 'qw']) {
    assert.ok(Math.abs(sim.snapshot()[key] - saved[key]) < 1e-5, key);
  }
  assert.equal(sim.snapshot().sleeping, true);
});

test('向街道尽头持续牵引或高速释放，侧招仍留在可玩区', async t => {
  const { sim, tick } = await setup(t);
  sim.grab();
  tick(80, { x: -8.02, y: 4.5, z: 0 });
  tick(420, { x: -60, y: 4.5, z: 0 });
  assert.ok(sim.snapshot().x < -41 && inStreet(sim.snapshot().x, sim.snapshot().z));
  sim.release({ ...still, x: -27 });
  tick(600);
  assert.ok(inStreet(sim.snapshot().x, sim.snapshot().z));
});

test('侧招质心静止时，翻转的上沿仍可击中已开孔玻璃的实际余料', async t=>{
  const panel = {...glass,x:-7.72,y:4.5,z:6.77,width:.1,height:2,depth:1.2};
  const edge = {...panel,y:5.36,z:6.4,height:.12,depth:.14};
  const sim = await createSignPhysics([panel],[],20);
  t.after(()=>sim.dispose());
  sim.world.gravity = still;
  sim.replace(panel.id,[edge]);
  sim.grab();
  sim.release(still);
  sim.world.forEachRigidBody(b=>b.setAngvel({...still,z:-4},true));
  const hits = Array.from({length:10},()=>sim.step()).flat();
  assert.equal(hits.length,1);
  const [{id,speed,point:[x,y,z]}] = hits;
  assert.equal(id,panel.id);
  assert.ok(speed>3 && speed<4);
  assert.ok(Math.abs(x-edge.x)<=edge.width/2+1e-6 && Math.abs(y-edge.y)<=edge.height/2+1e-6 &&
    Math.abs(z-edge.z)<=edge.depth/2+1e-6);
});

test('侧招和残骸同向轻碰不计伤害，快速追撞静止残骸只计一次真实冲击', async t=>{
  for (const [x,signSpeed,pieceSpeed,expected] of [[-8.37,3.8,4.5,0],[-6.8,6,0,1]]) {
    const pane = {...glass,x,y:4.5,z:6.77,width:.2,height:1,depth:.9};
    const sim = await createSignPhysics([],[],20);
    t.after(()=>sim.dispose());
    sim.world.gravity = still;
    const impacts = [];
    const rubble = createRubble({blueprint:{parts:[pane]},debris:new Set()},sim.world,(_,p,speed)=>impacts.push(speed));
    rubble.spawn([pane],1,{...still,x:pieceSpeed},still);
    sim.grab();
    sim.release({...still,x:signSpeed});
    let contacts = 0;
    for (let i=0;i<30;i++) {
      sim.step(undefined,rubble.before(),(a,b,id,motion)=>{
        if (motion) contacts++;
        rubble.contact(a,b,id,motion);
      });
      assert.deepEqual(rubble.after(),[]);
    }
    assert.ok(contacts>0);
    assert.equal(impacts.length,expected);
    if (expected) assert.ok(impacts[0]>5 && impacts[0]<6);
  }
});

test('旋转侧招在空中首凿后保留姿态、偏心速度场和剩余材料质量，不留下第二套碰撞体', async t=>{
  const sim = await createSignPhysics([],[],20);
  t.after(()=>sim.dispose());
  const debris = new Set();
  const rubble = createRubble({blueprint:{parts:[bladePart]},debris},sim.world,()=>{});
  sim.grab();
  sim.release({x:1,y:-1.2,z:2});
  let original;
  sim.world.forEachRigidBody(b=>{original=b;});
  original.setAngvel({x:.2,y:1,z:2},true);
  for (let i=0;i<12;i++) sim.step();
  const center = new Vector3().copy(original.worldCom());
  const mass = original.mass(), q = original.rotation();
  const matrix = new Matrix4().makeRotationFromQuaternion(new Quaternion(q.x,q.y,q.z,q.w).normalize())
    .setPosition(center).multiply(new Matrix4().makeTranslation(-bladePart.x,-bladePart.y,-bladePart.z));
  const {velocity,spin} = sim.takeBlade();
  const piece = rubble.spawn([bladePart],0,velocity,spin,matrix);
  assert.equal(original.isValid(),false);
  assert.ok(Math.abs(piece.mass-mass)<1e-5);
  const dir = new Vector3(1,0,0).transformDirection(matrix);
  const eye = new Vector3(bladePart.x-1,bladePart.y+.64,bladePart.z+.3).applyMatrix4(matrix);
  const volume = b=>b.width*b.height*b.depth;
  let removed = 0;
  rubble.chisel(rubble.hit(eye,dir,2),dir,false,(_p,_c,_x,_y,_z,cell)=>{removed+=volume(cell);});
  assert.ok(removed>0);
  assert.equal(piece.body.isValid(),false);
  assert.equal(debris.size,1);
  const [child] = debris;
  assert.equal(sim.world.bodies.len(),1);
  assert.equal(child.body.numColliders(),child.boxes.length);
  const offset = new Vector3().copy(child.body.worldCom()).sub(center);
  const dv = new Vector3().crossVectors(spin,offset);
  assert.ok(dv.length()>.001);
  assert.ok(dv.add(velocity).distanceTo(child.body.linvel())<1e-5);
  assert.ok(child.spin.distanceTo(spin)<1e-5);
  assert.ok(child.matrix.elements.every((v,i)=>Math.abs(v-matrix.elements[i])<1e-5));
  assert.ok(Math.abs(child.mass-mass*(1-removed/volume(bladePart)))<1e-5);
  assert.ok(Math.abs(child.boxes.reduce((v,b)=>v+volume(b),removed)-volume(bladePart))<1e-8);
});

test('街道路面被挖空后，平放的侧招落在基岩并休眠，无反复抬升', async t=>{
  const ground = {...glass,id:'road/test',x:-5,y:-.15,z:2,width:4,height:.3,depth:4};
  const sim = await createSignPhysics([ground],[]);
  t.after(()=>sim.dispose());
  const pose = {...sim.snapshot(),x:-5,y:.23,z:2,qz:Math.SQRT1_2,qw:Math.SQRT1_2,detached:true};
  sim.restore(pose,new Set([ground.id]));
  sim.grab();
  sim.release(still);
  for (let i=0;i<180;i++) assert.deepEqual(sim.step(),[]);
  const settled = sim.snapshot();
  assert.ok(settled.sleeping);
  assert.ok(Math.abs(settled.y-bedrock-bladePart.width/2)<.005);
  sim.restore(settled,new Set([ground.id]));
  assert.deepEqual(sim.step(),[]);
  assert.ok(Math.abs(sim.snapshot().y-settled.y)<1e-6);
});
