import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4 } from 'three/webgpu';
import source from '../src/game/city/orchard.json' with { type: 'json' };
import { district } from '../src/game/city/district.ts';
import { spawn } from '../src/game/gameplay/walk.ts';
import { locomotion } from '../src/game/gameplay/locomotion.ts';
import { buildApartment, entrances, stairs } from '../src/game/world/apartment.ts';
import { buildShell } from '../src/game/world/shell.ts';

const city = district(source);
const parts = [...buildApartment(), ...buildShell()];

const dt = 1 / 60;
const stride = 3 * dt;
const move = locomotion(city, [], parts);
const close = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-6, value + ' 应为 ' + expected);
const playerAt = (x, z = 6, y = .15) => ({ ...spawn(), yaw: 0, x, z, y });
const block = {id: '测试', x: 0, y: 0, z: 0, width: 4, height: 2, depth: .2};
const street = () => locomotion({buildings: [], sidewalks: []}, [], []);

test('实楼：落板挤压的侧让与自身移动合计不超过一个奔跑步，不能穿到邻楼',()=>{
  const wall={...block,id:'front/b1-v1/side/0',role:'wall',z:.47,y:1.5,height:3}
  const walk=locomotion({buildings:[],sidewalks:[]},[],[wall])
  const p=playerAt(0,0,0)
  walk.rubble([{boxes:[{...block,height:.2}],matrix:new Matrix4().makeTranslation(0,.6,0)}])
  for(let i=0;i<10&&!walk.safe(p);i++) {
    const {x,y,z}=p
    walk(p,0,-1,6*dt,false,dt)
    assert(Math.hypot(p.x-x,p.z-z)<=6*dt+1e-6)
    assert(p.y-y<=.21)
    assert(p.z<.1)
  }
  assert(walk.safe(p))
  assert(p.z<=-.4||Math.abs(p.y-.7)<1e-6)
})

test('实楼：厚板压顶时沿脚印逐步脱困，不能一次越过整堆或在堆内报停稳',()=>{
  const walk=locomotion({buildings:[],sidewalks:[]},[],[{...block,x:10,role:'wall'}])
  const p=playerAt(0,0,0)
  const stack=Array.from({length:8},(_,i)=>({boxes:[{...block,width:6,height:1.8,depth:6}],
    matrix:new Matrix4().makeTranslation(0,.9+1.8*i,0)}))
  walk.rubble(stack)
  for(let i=0;i<180&&!walk.safe(p);i++) {
    const y=p.y
    walk(p,0,0,0,false,dt)
    assert(p.y>y&&p.y-y<=.21+1e-6)
    assert.equal(p.grounded,walk.safe(p))
  }
  assert(walk.safe(p))
  close(p.y,14.4)
})

test('实楼：固定楼板截住上方时沿侧面退出，落块移走后不继续上升',()=>{
  const slab={...block,role:'slab',y:2,height:.2,depth:5}
  const walk=locomotion({buildings:[],sidewalks:[]},[],[slab])
  const p=playerAt(0,0,0)
  walk.rubble([{boxes:[{...block,height:.5,depth:1}],matrix:new Matrix4().makeTranslation(0,.45,0)}])
  for(let i=0;i<20&&!walk.safe(p);i++) {
    const {x,z}=p
    walk(p,0,0,0,false,dt)
    assert(Math.hypot(p.x-x,p.z-z)<=.100001)
    close(p.y,0)
  }
  assert(walk.safe(p))
  assert(Math.abs(p.z)>=.8-1e-6)
  walk.rubble([])
  walk(p,0,0,0,false,dt)
  close(p.y,0)
})

const lowSlab = {...block, role: 'slab', y: 2, width: 18, depth: 18, height: .2};
const pile = (width, x = 0, depth = width) => ({
  boxes: [{...block, width, depth, height: .5}], matrix: new Matrix4().makeTranslation(x, .45, 0),
});

test('实楼：固定楼板下的宽残骸可逐步侧移到可存档位置，移动与跳跃不叠加', () => {
  const walk = locomotion({buildings: [], sidewalks: []}, [], [lowSlab]);
  for (const width of [5, 5.4, 5.6, 6, 12]) {
    const p = playerAt(0, 0, 0);
    walk.rubble(width === 12 ? [-4, 0, 4].map(x => pile(4, x, 12)) : [pile(width)]);
    assert.equal(walk.safe(p), false);
    for (let i = 0; i < 720 && !walk.safe(p); i++) {
      const {x, z} = p;
      walk(p, 1, 0, 6 * dt, true, dt);
      assert(Math.hypot(p.x - x, p.z - z) <= .100001);
      assert.equal(p.grounded, walk.safe(p));
    }
    assert(walk.safe(p), `${width} 米宽的堆积仍未脱困`);
    close(p.y, 0);
    assert(Math.max(Math.abs(p.x), Math.abs(p.z)) >= width / 2 + .3 - 1e-6);
  }
});

// 门心在 x=3.5 的墙上，余下三面封死。1.2 米门扣掉脚印后只剩左右各 .3 米。
function doorway(angle) {
  const center = 3.5 * Math.tan(angle);
  const walls = [
    {...block, id: 'back', y: 1, x: -3.5, width: .1, depth: 8},
    ...[-1, 1].flatMap(s => [
      {...block, id: 'side' + s, y: 1, z: s * 3.5, width: 8, depth: .1},
      {...block, id: 'door' + s, y: 1, x: 3.5, z: center + s * 3.6, width: .1, depth: 6},
    ]),
  ];
  return locomotion({buildings: [], sidewalks: []}, [], [lowSlab, ...walls]);
}

test('实楼：6.4 米残骸下沿玩家输入穿过 0 至 30 度的斜向窄门', () => {
  for (const degrees of [0, 5, 10, 15, 20, 25, 30]) {
    const angle = degrees * Math.PI / 180;
    const walk = doorway(angle);
    const start = () => ({...playerAt(0, 0, 0), yaw: -angle});
    const control = start();
    for (let i = 0; i < 50; i++) walk(control, 1, 0, 6 * dt, false, dt);
    assert(control.x > 4 && walk.safe(control), `${degrees} 度门本身不可通行`);

    const p = start();
    walk.rubble([pile(6.4)]);
    for (let i = 0; i < 720 && !walk.safe(p); i++) {
      const {x, z} = p;
      walk(p, 1, 0, 6 * dt, true, dt);
      assert(Math.hypot(p.x - x, p.z - z) <= .100001);
      close(p.z, p.x * Math.tan(angle));
      assert.equal(p.grounded, walk.safe(p));
    }
    assert(p.x >= 3.5 && walk.safe(p), `${degrees} 度出口仍被困`);
    close(p.y, 0);
  }
});

test('实楼：窄门每半度扫查，静止、反向或斜推撞墙也能逐步脱困', () => {
  for (let degrees = -30; degrees <= 30; degrees += .5) {
    const angle = degrees * Math.PI / 180;
    const walk = doorway(angle), fixed = doorway(angle);
    walk.rubble([pile(6.4)]);
    // 对准门心、静止、朝后墙、沿世界 X 轴、偏离门心约 11 度。
    for (const [right, yaw] of [[1, -angle], [0, 0], [-1, 0], [1, 0], [1, -angle - .19]]) {
      const p = {...playerAt(0, 0, 0), yaw};
      for (let i = 0; i < 90 && !walk.safe(p); i++) {
        const {x, z} = p;
        walk(p, right, 0, 6 * dt, true, dt);
        assert(Math.hypot(p.x - x, p.z - z) <= .100001);
        assert(fixed.safe(p), '不得抬升或穿过固定墙');
      }
      assert(p.x >= 3.5 && walk.safe(p), `${degrees} 度出口、输入 ${right}、朝向 ${yaw} 仍被困`);
    }
  }
});

test('实楼：密集残块跨格探路与整板一致，离开堆积前不能报停稳', () => {
  const angle = -20 * Math.PI / 180;
  const walk = doorway(angle), solid = doorway(angle);
  walk.rubble([{
    boxes: Array.from({length: 32 * 32}, (_, i) => ({
      ...block, x: (i % 32 - 15.5) * .2, z: (Math.floor(i / 32) - 15.5) * .2,
      width: .2, depth: .2, height: .5,
    })),
    matrix: new Matrix4().makeTranslation(0, .45, 0),
  }]);
  solid.rubble([pile(6.4)]);
  const p = playerAt(0, 0, 0), reference = playerAt(0, 0, 0);
  for (let i = 0; i < 90 && !walk.safe(p); i++) {
    walk(p, 0, 0, 0, false, dt);
    solid(reference, 0, 0, 0, false, dt);
    assert.deepEqual(p, reference);
    assert.equal(walk.safe(p), solid.safe(reference));
  }
  assert(p.x >= 3.5 && walk.safe(p));
});

test('实楼：玩家输入指向可达出口时优先于更近的固定方向', () => {
  const walk = locomotion({buildings: [], sidewalks: []}, [], [lowSlab]);
  walk.rubble([pile(6.4)]);
  const p = playerAt(0, 0, 0);
  walk(p, -.3, .4, stride, false, dt);
  close(p.x, -.06);
  close(p.z, -.08);
  close(p.y, 0);
});

function roomWalls() {
  return [-1, 1].flatMap(s => [
    {...block, id: 'x' + s, x: s * 3.5, y: 1, width: .2, depth: 8},
    {...block, id: 'z' + s, z: s * 3.5, y: 1, width: 8},
  ]);
}

test('实楼：宽残骸下没有可用出口时不穿墙，打开一侧后重新探路', () => {
  const missing = new Set();
  const walk = locomotion({buildings: [], sidewalks: []}, [], [lowSlab, ...roomWalls()], missing);
  const p = playerAt(0, 0, 0);
  walk.rubble([pile(8)]);
  for (let i = 0; i < 60; i++) walk(p, 1, 0, 6 * dt, true, dt);
  assert(!walk.safe(p) && !p.grounded && p.y <= .1 + 1e-6);
  close(p.x, 0);
  close(p.z, 0);
  missing.add('x-1');
  for (let i = 0; i < 90 && !walk.safe(p); i++) walk(p, 0, 0, 0, false, dt);
  assert(walk.safe(p) && p.x <= -4.3 + 1e-6);
});

test('实楼：顶板下不能翻越时保留原脚面，先封闭再打开低门也能逐步脱困', () => {
  const room = [...roomWalls(), {...lowSlab, y: 2.4},
    {...block, id: 'lintel', x: 3.5, y: 2.15, width: .2, depth: 8, height: .3}];
  for (const wait of [0, 60]) for (const control of [false, true]) {
    const missing = new Set();
    const walk = locomotion({buildings: [], sidewalks: []}, [], room, missing);
    const p = playerAt(0, 0, 0);
    walk.rubble([{boxes: [{...block, width: 6.4, depth: 6.4, height: .7}],
      matrix: new Matrix4().makeTranslation(0, .35, 0)}]);
    function step() {
      const {x, z} = p;
      (control ? walk.control : walk)(p, 1, 0, 6 * dt, false, dt);
      assert(Math.hypot(p.x - x, p.z - z) <= .100001);
      assert.equal(p.grounded, walk.safe(p));
      close(p.y, 0);
    }
    for (let i = 0; i < wait; i++) {
      step();
      close(p.x, 0);
      close(p.z, 0);
    }
    missing.add('x1');
    for (let i = 0; i < 90 && !walk.safe(p); i++) step();
    assert(p.x >= 3.5 && walk.safe(p), JSON.stringify(p));
  }
});

test('实楼：净高不足时脚下新增薄残骸不能自动抬脚入顶，横移可脱困', () => {
  for (const control of [false, true]) {
    const walk = locomotion({buildings: [], sidewalks: []}, [], [{...lowSlab, y: 1.95}]);
    const p = playerAt(0, 0, 0);
    assert(walk.safe(p));
    walk.rubble([{boxes: [{...block, width: 1, depth: 1, height: .1}],
      matrix: new Matrix4().makeTranslation(0, .05, 0)}]);
    assert(!walk.safe(p));
    for (let i = 0; i < 90; i++) {
      const {x, z} = p;
      (control ? walk.control : walk)(p, 1, 0, 6 * dt, false, dt);
      assert(Math.hypot(p.x - x, p.z - z) <= .100001);
      assert.equal(p.grounded, walk.safe(p), JSON.stringify(p));
      close(p.y, 0);
    }
    assert(p.x >= .8 && walk.safe(p));
  }
});

test('刷新静态墙并替换成斜靠的残块，空角可走，搬开后原处不再阻挡', () => {
  const walk = street(), p = playerAt(0, -1.5, 0);
  walk.refresh([{...block, y: 1}]);
  assert.equal(walk.safe(playerAt(-1, 0, 0)), false);
  walk.refresh([]);
  assert.ok(walk.safe(playerAt(-1, 0, 0)));
  const matrix = new Matrix4().makeRotationY(Math.PI / 4).setPosition(0, 1, 0);
  walk.rubble([{boxes: [block], matrix}]);
  assert.ok(walk.safe(playerAt(1, 1, 0)));
  assert.equal(walk.safe(playerAt(1, -1, 0)), false);
  for (let i = 0; i < 60; i++) walk(p, 0, -1, stride, false, dt);
  assert.ok(p.z < -.7 && p.z > -.8);
  matrix.setPosition(4, 1, 0);
  walk.rubble([{boxes: [block], matrix}]);
  for (let i = 0; i < 40; i++) walk(p, 0, -1, stride, false, dt);
  assert.ok(p.z > 1 && walk.safe(p));
  walk.rubble([]);
  assert.ok(walk.safe(playerAt(4, 0, 0)));
});

test('能沿倾斜的楼板行走，站立高度取脚印所在断面；搬走后落地', () => {
  const walk = street(), p = playerAt(-2.5, 0, 0);
  const matrix = new Matrix4().makeRotationZ(.2).setPosition(0, .45, 0);
  walk.rubble([{boxes: [{...block, height: .1, depth: 2}], matrix}]);
  for (let i = 0; i < 50; i++) walk(p, 1, 0, stride, false, dt);
  close(p.x, 0);
  close(p.y, .45 + .30 * Math.tan(.2) + .05 / Math.cos(.2));
  assert.ok(walk.safe(p));
  for (let i = 0; i < 30; i++) walk(p, 1, 0, stride, false, dt);
  assert.ok(p.y > .8 && walk.safe(p));
  walk.rubble([]);
  assert.equal(walk.safe(p), false);
  for (let i = 0; i < 60; i++) walk(p, 0, 0, 0, false, dt);
  close(p.y, 0);
  assert.ok(walk.safe(p));
});

test('落物侵入站立空间时从侧面脱困，大板覆盖时站回板面', () => {
  const walk = street();
  for (const depth of [.2, 5]) {
    const p = playerAt(0, 0, 0);
    walk.rubble([{boxes: [{...block, height: .2, depth}], matrix: new Matrix4().makeTranslation(0, .6, 0)}]);
    assert.equal(walk.safe(p), false);
    walk(p, 0, 0, 0, false, dt);
    assert.ok(walk.safe(p));
    if (depth < 1) assert.ok(Math.abs(p.z) >= .4);
    else close(p.y, .7);
  }
  const p = playerAt(0, 0, 0);
  walk.rubble([.6, 2].map(y => ({boxes: [{...block, height: .2, depth: 5}],
    matrix: new Matrix4().makeTranslation(0, y, 0)})));
  walk(p, 0, 0, 0, false, dt);
  close(p.y, 2.1);
  assert.ok(walk.safe(p));
});

test('拆掉脚下支撑后不接受上一物理步的站立位置，落稳后恢复', () => {
  const missing = new Set();
  const simulate = locomotion(city, [], parts, missing);
  const p = playerAt(-13.05, 18.45, 3.95);
  assert.ok(simulate.safe(p));
  missing.add('120/slab/2a');
  assert.equal(simulate.safe(p), false);
  for (let i = 0; i < 90; i++) simulate(p, 0, 0, 0, false, dt);
  assert.ok(p.grounded && p.y < 3 && simulate.safe(p));
});

function advance(p, dx, dz, count) {
  for (let i = 0; i < count; i++) move(p, dx, -dz, stride, false, dt);
}

function walkTo(p, x, z) {
  const dx = x - p.x, dz = z - p.z;
  const distance = Math.hypot(dx, dz);
  const ticks = Math.ceil(distance / stride);
  for (let i = 0; i < ticks; i++) move(p, dx / distance, -dz / distance, distance / ticks, false, dt);
  close(p.x, x);
  close(p.z, z);
  assert.ok(p.grounded);
}

test('由门厅逐级上楼，穿过平台进出 2A 和 2B，再下到街面', () => {
  const p = playerAt(entrances.lobby);
  const levels = new Set();
  for (let i = 0; i < 249; i++) {
    const previous = p.y;
    advance(p, 0, 1, 1);
    assert.ok(p.grounded && p.y >= previous - 1e-6 && p.y - previous <= stairs.rise + 1e-6);
    levels.add(Math.round(p.y * 100));
  }
  assert.equal(levels.size, stairs.count + 1);
  close(p.y, 3.95);
  close(p.z, 18.45);
  for (const [x, z] of [[-13.05, 18.45], [-13.05, 17.4], [-13.05, 18.45], [-18.5, 18.45],
    [-18.5, 10.4], [-18.5, 18.45], [entrances.lobby, 18.45]]) {
    walkTo(p, x, z);
    close(p.y, 3.95);
  }
  for (let i = 0; i < 249; i++) {
    const previous = p.y;
    advance(p, 0, -1, 1);
    assert.ok(p.grounded && p.y <= previous + 1e-6 && previous - p.y <= stairs.rise + 1e-6);
  }
  close(p.z, 6);
  close(p.y, .15);
});

test('商店两门可来回进出，门旁外墙、收银台、叠衣台和扶手分别挡路', () => {
  for (const x of [entrances.deli, entrances.laundry]) {
    const p = playerAt(x);
    walkTo(p, x, 10);
    walkTo(p, x, 6);
  }
  const wall = playerAt(-11);
  advance(wall, 0, 1, 100);
  assert.ok(wall.z < 7.7 && wall.z > 7);
  const deli = playerAt(entrances.deli);
  walkTo(deli, entrances.deli, 9.2);
  advance(deli, 1, 0, 60);
  assert.ok(deli.x > -13 && deli.x < -12.5);
  const laundry = playerAt(entrances.laundry);
  advance(laundry, 0, 1, 160);
  assert.ok(laundry.z > 10.8 && laundry.z < 11.3);
  const stair = playerAt(entrances.lobby);
  walkTo(stair, entrances.lobby, 14);
  advance(stair, 1, 0, 40);
  assert.ok(stair.x > -15.2 && stair.x < -15);
});

test('跳跃不能在空中重复起跳，遇过梁止升，并落回原楼层', () => {
  function jump(p) {
    let peak = p.y;
    for (let i = 0; i < 60; i++) {
      move(p, 0, 0, 0, i === 0 || i === 12, dt);
      peak = Math.max(peak, p.y);
    }
    assert.ok(p.grounded);
    close(p.vy, 0);
    return peak;
  }
  const street = playerAt(0, 0, 0);
  const peak = jump(street);
  assert.ok(peak > .7 && peak < .9);
  close(street.y, 0);
  const doorway = playerAt(entrances.lobby, 7.8);
  assert.ok(jump(doorway) <= .70 + 1e-6);
  close(doorway.y, .15);
  const landing = playerAt(entrances.lobby, 18.45, 3.95);
  close(jump(landing), peak + 3.95);
  close(landing.y, 3.95);
});

test('路缘随脚步升降，街具、邻楼和街道尽头不可穿越', () => {
  const curb = playerAt(entrances.lobby, 3, 0);
  walkTo(curb, curb.x, 6);
  close(curb.y, .15);
  walkTo(curb, curb.x, 3);
  close(curb.y, 0);
  const blocked = locomotion(city, [{ x: 1, z: 0, halfX: .2, halfZ: .2 }], parts);
  const street = playerAt(0, 0, 0);
  for (let i = 0; i < 80; i++) blocked(street, 1, 0, stride, false, dt);
  assert.ok(street.x > .4 && street.x < .6);
  const edge = playerAt(41, 0, 0);
  advance(edge, 1, 0, 60);
  assert.ok(edge.x > 41.9 && edge.x <= 42);
  const neighbor = playerAt(12, -4);
  advance(neighbor, 0, -1, 100);
  assert.ok(neighbor.z > -8.4 && neighbor.z < -4);
});
