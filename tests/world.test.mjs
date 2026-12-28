import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixedClock, STEP} from '../src/game/app/clock.ts';
import {blueprint, WorldState} from '../src/game/world/state.ts';
import {district} from '../src/game/city/district.ts';
import raw from '../src/game/city/orchard.json' with {type:'json'};

test('蓝图编号不依赖创建顺序，不能修改源快照或在多个世界间泄漏', () => {
  const source = structuredClone(raw);
  const first = blueprint(district(source), []);
  const second = blueprint(district({...source, buildings: [...source.buildings].reverse()}), []);
  assert.deepEqual(first.entities, second.entities);
  assert.equal(first.entities.length, 160);
  assert.ok(first.entities.includes('building:120'));
  assert.throws(() => { first.city.buildings[0].height = 0; });
  assert.deepEqual(source, raw);
  assert.throws(() => blueprint(first.city, [{id: 'dup'}, {id: 'dup'}]));
  const a = new WorldState(first), b = new WorldState(second);
  assert.deepEqual(a.player, b.player);
  a.player.x++;
  assert.notEqual(a.player.x, b.player.x);
});

test('仅过期区域任务和重建前任务失效，返回街口不重建世界', () => {
  const state = new WorldState(blueprint(district(structuredClone(raw)), []));
  const local = state.ticket('building:120'), other = state.ticket('building:552817');
  state.change('building:120');
  state.home();
  assert.equal(local(), false);
  assert.equal(other(), true);
  state.reset();
  assert.equal(other(), false);
  assert.equal(local(), false);
});

test('30、60、144 Hz 均每秒推进 60 步；暂停后限制追帧', () => {
  for (const rate of [30, 60, 144]) {
    let count = 0;
    const clock = fixedClock();
    const step = dt => { assert.equal(dt, STEP); count++; };
    for (let i = 0; i < rate; i++) clock(1 / rate, step);
    assert.equal(count, 60);
    clock(10, step);
    assert.equal(count, 66);
  }
});

test('单步耗尽一帧时先绘制，再按原输入时间顺序补完积压', () => {
  let now = 0;
  const clock = fixedClock(() => now);
  const lag = [];
  const step = (dt, age) => {
    assert.equal(dt, STEP);
    lag.push(Math.round(age / STEP));
    now += lag.length === 1 ? 18 : 2;
  };
  clock(4 * STEP, step);
  assert.deepEqual(lag, [3]);
  clock(0, step);
  assert.deepEqual(lag, [3, 2, 1, 0]);
});

test('重负载追帧分批执行，后续帧按原顺序补足固定步', () => {
  let time = 0, count = 0;
  const clock = fixedClock(() => time);
  const step = dt => {
    assert.equal(dt, STEP);
    time += 12;
    count++;
  };
  clock(5 * STEP, step);
  assert.equal(count, 2);
  clock(STEP, step);
  assert.equal(count, 4);
  clock(0, step);
  assert.equal(count, 6);
  clock(0, step);
  assert.equal(count, 6);
});
