import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4 } from 'three/webgpu';
import source from '../src/game/city/orchard.json' with { type: 'json' };
import { district } from '../src/game/city/district.ts';
import { spawn } from '../src/game/gameplay/walk.ts';
import { fixedClock } from '../src/game/app/clock.ts';
import { locomotion } from '../src/game/gameplay/locomotion.ts';
import { buildApartment, entrances, stairs } from '../src/game/world/apartment.ts';
import { buildShell } from '../src/game/world/shell.ts';

const dt = 1 / 60;
const street = (parts = []) => locomotion({buildings: [], sidewalks: []}, [], parts);
const origin = () => ({...spawn(), x: 0, y: 0, z: 0, yaw: 0});
const ledge = (height, depth = 2, gap = .1) => ({
  id: 'ledge', x: 0, y: height / 2, z: -(.3 + gap + depth / 2), width: 4, height, depth,
});
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' 应为 ' + b);

test('四档渲染帧率固定步的真人移动、起跳与落地一致，长帧不补过期输入', () => {
  function run(hz) {
    const walk = street(), p = origin(), clock = fixedClock(() => 0);
    let ticks = 0, peak = 0;
    for (let frame = 0; frame < hz * 10; frame++) clock(1/hz, dt => {
      walk.control(p, 0, ticks < 300 ? 1 : -1, dt * 3.5, ticks === 35, dt);
      ticks++;
      peak = Math.max(peak,p.y);
    });
    assert.equal(ticks,600);
    assert.ok(peak > .79 && peak < .82 && p.grounded);
    return {peak, p};
  }
  const base = run(60);
  for (const hz of [30,120,144]) assert.deepEqual(run(hz),base);
  for (const elapsed of [.1,.25,.5]) {
    const clock = fixedClock(() => 0);
    const ages = [];
    clock(elapsed, (_,age) => ages.push(age));
    assert.equal(ages.length,6);
    assert.equal(ages.filter(age => age <= .005).length,1);
  }
});
function run(walk, p, n, right = 0, forward = 0, speed = 6) {
  for (let i = 0; i < n; i++) walk.control(p, right, forward, speed * dt, false, dt);
}

test('真人步行和冲刺六步提速、四步停下，斜向不增速，取消时清掉惯性', () => {
  for (const speed of [3.5, 6]) for (const right of [0, 1]) {
    const walk = street(), p = origin();
    for (let i = 1; i <= 12; i++) {
      const {x, z} = p;
      run(walk, p, 1, right, 1, speed);
      close(Math.hypot(p.x - x, p.z - z), speed * dt * Math.min(i / 6, 1));
    }
    for (let i = 1; i <= 6; i++) {
      const {x, z} = p;
      run(walk, p, 1, 0, 0, 3.5);
      close(Math.hypot(p.x - x, p.z - z), speed * dt * Math.max(0, 1 - i / 4));
    }
    run(walk, p, 6, right, 1, speed);
    walk.cancel();
    const stopped = {...p};
    run(walk, p, 12);
    assert.deepEqual(p, stopped);
  }
});

test('地面反向首步即后退，冲刺切步行和摇杆半推都不沿旧方向滑行', () => {
  for (const speed of [3.5,6]) for (const tilt of [.5,1]) {
    const walk = street(), p = origin();
    p.yaw = 2.43;
    run(walk,p,12,-1,0,speed);
    const {x,z} = p;
    run(walk,p,1,tilt,0,3.5);
    close((p.x-x)*Math.cos(p.yaw)-(p.z-z)*Math.sin(p.yaw),3.5*dt/6);
  }
});

test('斜推贴墙保留切向速度，转离墙面不会积攒法向速度', () => {
  const walk = street([{...ledge(3, .1), width: 20}]), p = origin();
  run(walk, p, 36, 1, 1);
  const {x, z} = p;
  run(walk, p, 24, 1, 1);
  assert.ok(z >= -.100001 && walk.safe(p));
  close(z, p.z);
  close(p.x - x, 24 * 6 * dt / Math.SQRT2);
  run(walk, p, 1, 0, -1);
  assert.ok(p.z > z);
});

test('正向抵住 45 度竖直残墙时沿墙滑动，不穿透或超速', () => {
  const walk = street(), p = origin();
  walk.rubble([{boxes: [{...ledge(3, .1), z: 0, width: 16}],
    matrix: new Matrix4().makeRotationY(Math.PI / 4).setPosition(0, 0, -1)}]);
  for (let i = 0; i < 60; i++) {
    const {x, z} = p;
    run(walk, p, 1, 0, 1);
    assert.ok(walk.safe(p) && p.x + p.z > -.33);
    assert.ok(Math.hypot(p.x - x, p.z - z) <= .100001);
  }
  assert.ok(p.x > 2.5 && p.z < -2.5);
});

test('选用实际步速上下原街角 20 级楼梯和路缘，逐级贴合不中断', () => {
  const walk = locomotion(district(source), [], [...buildApartment(), ...buildShell()]);
  for (const speed of [3.5, 6]) {
    const p = {...origin(), x: entrances.lobby, z: 3};
    walk.cancel();
    for (const direction of [1, -1]) {
      const levels = new Set();
      for (let i = 0; i < 350 && (direction === 1 ? p.z < 18.4 : p.z > 3); i++) {
        const y = p.y;
        run(walk, p, 1, 0, -direction, speed);
        assert.ok(p.grounded && walk.safe(p));
        assert.ok(direction * (p.y - y) >= -1e-6 && Math.abs(p.y - y) <= stairs.rise + 1e-6);
        levels.add(Math.round(p.y * 100));
      }
      assert.equal(levels.size, stairs.count + 2);
      close(p.y, direction === 1 ? 3.95 : 0);
    }
  }
});

test('自动跨阶上限 21 厘米，更高的边沿必须主动跳跃', () => {
  for (const height of [.15, .21, .22, .9]) {
    const walk = street([ledge(height)]), p = origin();
    run(walk, p, 12, 0, 1);
    assert.ok(p.grounded && walk.safe(p));
    close(p.y, height <= .21 ? height : 0);
    if (height > .21) assert.ok(p.z >= -.100001);
  }
});

test('起跳后松开或反向都保留惯性，不能靠二次输入再起跳', () => {
  for (const forward of [0, -1]) {
    const walk = street(), p = origin();
    run(walk, p, 10, 0, 1);
    walk.control(p, 0, 1, 6 * dt, true, dt);
    const z = p.z;
    walk.control(p, 0, forward, 6 * dt, true, dt);
    assert.ok(p.z < z - .09);
    close(p.vy, 4.55);
    run(walk, p, 38);
    assert.ok(p.grounded);
    close(p.y, 0);
  }
});

test('离开站立边缘后五步内可补跳一次，第六步失效', () => {
  for (const delay of [1, 5, 6]) {
    const walk = street([{...ledge(1), z: 1.295}]), p = {...origin(), y: 1};
    assert.ok(walk.safe(p));
    run(walk, p, 1, 0, 1);
    assert.ok(!p.grounded);
    run(walk, p, delay - 1);
    walk.control(p, 0, 0, 6 * dt, true, dt);
    assert.equal(p.vy > 0, delay <= 5);
    const vy = p.vy;
    walk.control(p, 0, 0, 6 * dt, true, dt);
    close(p.vy, vy - .25);
  }
});

test('落地前六步内的跳跃只触发一次，提前七步或中断则失效', () => {
  for (const [before, cancel] of [[1, false], [6, false], [7, false], [4, true]]) {
    const walk = street(), p = origin();
    walk.control(p, 0, 0, 6 * dt, true, dt);
    run(walk, p, 39 - before);
    walk.control(p, 0, 0, 6 * dt, true, dt);
    if (cancel) walk.cancel();
    run(walk, p, before - 1);
    assert.ok(p.grounded);
    run(walk, p, 1);
    assert.equal(p.vy > 0, before <= 6 && !cancel);
    run(walk, p, 50);
    assert.ok(p.grounded);
  }
});

test('主动向前跳可逐步登上 1.2 米高台，翻越期间转头不改变路径', () => {
  for (const h of [.81, 1, 1.2]) {
    const walk = street([ledge(h)]), p = origin();
    walk.control(p, 0, 1, 6 * dt, true, dt);
    p.yaw = 2;
    for (let i = 0; i < 40 && !p.grounded; i++) {
      const {x, y, z} = p;
      run(walk, p, 1);
      assert.ok(Math.hypot(p.x - x, p.y - y, p.z - z) <= .100001);
      assert.equal(p.yaw, 2);
    }
    assert.ok(p.grounded && walk.safe(p) && p.z < -.6);
    close(p.y, h);
  }
});

test('原地跳、过高、窄栏、太远、头顶或落点被挡均不触发攀爬', () => {
  const ceiling = {...ledge(.1, .1), id: 'ceiling', y: 2.7};
  for (const [parts, forward] of [
    [[ledge(1)], 0], [[ledge(1.21)], 1], [[ledge(1, .15)], 1], [[ledge(1, 1, .45)], 1],
    [[ledge(1), {...ceiling, z: 0}], 1], [[ledge(1), {...ceiling, z: -.85}], 1],
  ]) {
    const walk = street(parts), p = origin();
    walk.control(p, 0, forward, 6 * dt, true, dt);
    close(p.vy, 4.8);
    run(walk, p, 50);
    assert.ok(p.grounded && walk.safe(p));
    close(p.y, 0);
  }
});

test('翻越只允许停稳残骸，支承唤醒、缺失、出现阻挡或中断都恢复下落', () => {
  for (const mode of ['moving', 'woken', 'removed', 'blocked', 'cancelled', 'stable']) {
    const walk = street(), p = origin();
    let sleeping = mode !== 'moving';
    walk.rubble([{boxes: [ledge(1)], matrix: new Matrix4(), body: {isFixed: () => false, isSleeping: () => sleeping}}]);
    walk.control(p, 0, 1, 6 * dt, true, dt);
    if (mode === 'moving') {
      close(p.vy, 4.8);
      continue;
    }
    run(walk, p, 4);
    close(p.y, .45);
    if (mode === 'woken') sleeping = false;
    if (mode === 'removed') walk.rubble([]);
    if (mode === 'blocked') walk.refresh([{...ledge(.1, .1), z: -.8, y: 2.7}]);
    if (mode === 'cancelled') walk.cancel();
    run(walk, p, 1);
    assert.equal(p.y > .45, mode === 'stable');
    run(walk, p, 48);
    assert.ok(p.grounded && walk.safe(p));
    close(p.y, mode === 'stable' ? 1 : 0);
  }
});

test('真人输入被压顶时优先沿新方向退出宽堆，不叠加惯性、跳跃或翻越', () => {
  const slab = {...ledge(.2, 18), role: 'slab', y: 2, z: 0, width: 18};
  const walk = street([slab]), p = origin();
  run(walk, p, 6, 0, 1);
  const {z} = p;
  walk.rubble([{boxes: [{...ledge(.5, 12), width: 12, y: .45, z}], matrix: new Matrix4()}]);
  for (let i = 0; i < 64 && !walk.safe(p); i++) {
    const x = p.x;
    walk.control(p, 1, 0, 6 * dt, true, dt);
    close(p.x - x, .1);
    close(p.y, 0);
    close(p.z, z);
    assert.equal(p.grounded, walk.safe(p));
  }
  assert.ok(walk.safe(p));
  const escaped = {...p};
  run(walk, p, 10);
  assert.deepEqual(p, escaped);
});
