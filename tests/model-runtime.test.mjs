import {parseAsset} from '../src/game/engine/asset.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { Matrix4, Vector3 } from 'three/webgpu';
import { instantiate } from '../src/game/engine/instance.ts';
import { blueprint, WorldState } from '../src/game/world/state.ts';
import { collapse } from '../src/game/destruction/collapse.ts';
import { createRubble } from '../src/game/physics/rubble.ts';

const noop = () => {};
const still = new Vector3();
const forward = new Vector3(0,0,1);
const volume = boxes => boxes.reduce((sum,b) => sum+b.width*b.height*b.depth,0);
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-6, a+' != '+b);
const slab = { x:0, y:0, z:0, w:3, h:1, d:1, color:0x996644, material:'wood' };
const tower = { name:'独柱', pitch:.1, size:[3,8,1], boxes:[
  {...slab, anchor:true, material:'concrete'},
  {...slab, x:1, y:1, w:1, h:6},
  {...slab, y:7, protected:true, material:'metal'},
] };
const place = (asset,id='a',x=0) => instantiate(asset,{id,x,y:0,z:0});

function setup(parts) {
  const world = new WorldState(blueprint({buildings:[],curbs:[],sidewalks:[]},[],parts));
  const dropped = [], chips = [];
  const effects = { burst:noop, reset:noop, blocks:{
    emit(part,cut,dir,x,y,z,cell) { chips.push({part,x,y,z,cell}); },
  } };
  const rubble = {
    hit:noop,
    spawn(boxes) { dropped.push(boxes); },
    reset(saved=[]) { dropped.splice(0,dropped.length,...saved); },
  };
  const model = collapse(world,{parts:new Map(parts.map(p=>[p.id,p])),effects},
    {restore:noop,replace:noop,remove:noop,rubble});
  model.restore(null);
  function strike(x,y,area=false,single=false) {
    const result = model.strike(new Vector3(x,y,-1),forward,area,single);
    model.step();
    return result;
  }
  function save() {
    const {supports} = world;
    return JSON.parse(JSON.stringify({
      damage:[...world.marks.values()], failed:[...supports.failed], stress:supports.stress,
      cuts:[...world.cuts].flatMap(([id,list])=>list.map(c=>({id,...c}))),
      retained:[...supports.retained].map(([id,boxes])=>({id,boxes})), rubble:dropped,
    }));
  }
  return {world,model,strike,dropped,chips,save};
}

test('保护材料不受普通击打、精凿或共振损伤，邻件共振也只能使它脱落', () => {
  const parts = place(tower);
  const {world,strike,chips,dropped} = setup(parts);
  for (const [area,single] of [[false,false],[false,true],[true,false]]) {
    assert.equal(strike(0,.75,area,single),false);
    assert.deepEqual(world.surfaces,parts);
    assert.equal(world.cuts.size + chips.length + dropped.length,0);
  }
  assert.ok(strike(0,.55,true));
  assert.ok(!world.cuts.has(parts[2].id));
  assert.ok(chips.length > 0 && chips.every(c=>!c.part.protected));
  assert.deepEqual(dropped.flat().filter(p=>p.protected),[parts[2]]);
});

test('精凿每击只削一格，按实例格距逐层深入，锚定仍可切削', () => {
  assert.deepEqual(parseAsset(JSON.stringify(tower)),tower);
  for (const pitch of [.15,.2]) {
    const old = {...tower,pitch};
    assert.throws(()=>place(old),/10 厘米/);
    assert.throws(()=>parseAsset(JSON.stringify(old)),/10 厘米/);
    assert.equal(old.pitch,pitch);
  }
  {
    const pitch=.1;
    const asset = {name:'基座',pitch,size:[3,3,3],boxes:[{...slab,h:3,d:3,anchor:true}]};
    const {world,strike,chips,dropped} = setup(place(asset));
    for (let i=0; i<3; i++) {
      assert.ok(strike(0,1.5*pitch,false,true));
      assert.equal(chips.length,i+1);
      const {z,cell} = chips[i];
      near(z,(i-1)*pitch);
      for (const edge of [cell.width,cell.height,cell.depth]) near(edge,pitch);
      near(volume(world.surfaces),(26-i)*pitch**3);
    }
    assert.equal(strike(0,1.5*pitch,false,true),false);
    assert.equal(dropped.length,0);
  }
});

test('两座模型顶板相接不共用支撑，断柱后上半段和受保护顶板一起落下，读档不回填', () => {
  const first = place(tower), second = place(tower,'b',.3);
  const {world,model,strike,dropped,save} = setup([...first,...second]);
  assert.equal(dropped.length,0);
  assert.ok(strike(0,.35,false,true));
  assert.equal(dropped.length,1);
  assert.deepEqual(dropped[0].map(p=>p.id).sort(),[first[1].id,first[2].id].sort());
  near(volume(dropped[0]),6*tower.pitch**3);
  assert.deepEqual(world.surfaces.filter(p=>p.grid.group==='b'),second);
  near(volume(world.surfaces.filter(p=>p.grid.group==='a')),5*tower.pitch**3);
  const state = save(), remaining = world.surfaces;
  model.restore(state);
  assert.deepEqual(world.surfaces,remaining);
  assert.equal(model.step(),false);
  assert.equal(dropped.length,1);
  assert.equal(strike(0,.55,false,true),false);
  assert.ok(strike(0,.25,false,true));
  near(volume(world.surfaces.filter(p=>p.grid.group==='a')),4*tower.pitch**3);
  model.restore(save());
  near(volume(world.surfaces.filter(p=>p.grid.group==='a')),4*tower.pitch**3);
  assert.deepEqual(world.surfaces.filter(p=>p.grid.group==='b'),second);
});

test('保护不是锚定：未设置地基时，着地的受保护模型也会转入物理模拟', () => {
  const parts = place({...tower,boxes:[{...slab,protected:true}]});
  const {world,dropped} = setup(parts);
  assert.deepEqual(world.surfaces,[]);
  assert.deepEqual(dropped,[parts]);
});

test('旋转多材质刚体按自身格距精凿，重开后可续凿，共振保留受保护部分', async t => {
  await R.init();
  const physics = new R.World(still);
  t.after(()=>physics.free());
  const asset = {name:'复合板',pitch:.1,size:[3,6,3],boxes:[
    {...slab,h:3,d:3},
    {...slab,y:3,h:3,d:3,material:'metal',protected:true,color:0x555555},
  ]};
  const parts = place(asset), debris = new Set();
  const rubble = createRubble({blueprint:{parts},debris},physics,noop);
  const pose = new Matrix4().makeRotationY(.72).setPosition(3,.8,-4);
  const d = rubble.spawn(parts,0,still,still,pose);
  const dir = forward.clone().transformDirection(d.matrix);
  const ray = y => rubble.hit(new Vector3(0,y,-1).applyMatrix4(d.matrix),dir,2);
  const front = ray(.15), top = ray(.45);
  assert.equal(top.box.material,'metal');
  rubble.chisel(top,dir,true,assert.fail);
  assert.equal(ray(.15).piece,d);
  let count = 0;
  rubble.chisel(front,dir,false,(p,cut,x,y,z,cell)=>{
    assert.equal(p.material,'wood');
    near(cell.depth,.1);
    count++;
  },true);
  assert.equal(count,1);
  rubble.reset(rubble.save());
  near(ray(.15).distance-front.distance,.1);
  near(ray(.45).distance,top.distance);
  rubble.chisel(ray(.15),dir,true,p=>assert.equal(p.material,'wood'));
  assert.equal(ray(.15),undefined);
  assert.equal(debris.size,1);
  const remaining = ray(.45).piece;
  near(volume(remaining.boxes),27*.1**3);
  assert.ok(remaining.boxes.every(b=>b.protected && b.material==='metal'));
});
