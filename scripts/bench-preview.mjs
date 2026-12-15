import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const { values } = parseArgs({ options: { smoke: { type: 'boolean' }, single: { type: 'boolean' }, webgl: { type: 'boolean' } } });
const seconds = values.smoke ? 5 : 60, rounds = values.smoke || values.single ? 1 : 3;
const url = pathToFileURL('纽约街角-预览.html');
url.hash = values.webgl ? 'check&low&webgl' : 'check&low';

async function sample({ destroy, seconds }) {
  const g = window.preview;
  const frame = () => new Promise(requestAnimationFrame);
  const heap = () => performance.memory?.usedJSHeapSize ?? null;
  const intervals = [];
  const heapStart = heap();
  let heapPeak = heapStart, peakBodies = 0, peakMeshMs = 0;
  let rebuilt = 0, destroyed = 0, changes = 0, meters = 0, ticks = 0;
  let previousX = g.player.x, previousTick = g.tick;
  let previousMissing = g.missing.size, previousMarks = g.marks.size;
  const start = await frame();
  const resetPeriod = seconds === 5 ? 2.5 : 6;
  let last = start, nextReset = resetPeriod, direction = 1, pending, failure;
  for (;;) {
    const now = await frame();
    const t = (now - start) / 1000;
    intervals.push(now - last);
    last = now;
    const stats = g.stats();
    peakBodies = Math.max(stats.bodies, peakBodies);
    peakMeshMs = Math.max(stats.meshMs, peakMeshMs);
    if (heapStart !== null) heapPeak = Math.max(heapPeak, heap());
    ticks += Math.max(0, g.tick - previousTick);
    previousTick = g.tick;
    if (destroy) {
      if (failure) throw failure;
      destroyed += Math.max(0, g.missing.size - previousMissing);
      changes += Math.max(0, g.marks.size - previousMarks);
      previousMissing = g.missing.size;
      previousMarks = g.marks.size;
      if (!pending && t >= nextReset && seconds - t > 1) {
        nextReset += resetPeriod;
        // 重建期间仍连续采样 rAF；不能把异步等待误算成一帧卡顿或漏掉实际卡顿。
        pending = g.rebuild().then(async () => {
          rebuilt++;
          await window.rearm();
        }).catch(error => { failure = error; }).finally(() => { pending = undefined; });
      }
      Object.assign(g.player, { x: -6.4, y: .15, z: 10.25 + Math.sin(t * 1.65) * 1.75,
        yaw: Math.PI / 2, pitch: .28 * Math.sin(t * 2.7), grounded: true, vy: 0 });
    } else {
      meters += Math.abs(previousX - g.player.x);
      previousX = g.player.x;
      if (g.player.x < -25) direction = -1;
      if (g.player.x > 25) direction = 1;
      g.player.yaw = direction * Math.PI / 2;
      g.player.pitch = .12 + .13 * Math.sin(t * 1.3);
    }
    if (t >= seconds) break;
  }
  const heapEnd = heap();
  if (pending) await pending;
  if (failure) throw failure;
  intervals.sort((a, b) => a - b);
  return {
    seconds: (last - start) / 1000, frames: intervals.length, avgFPS: intervals.length * 1000 / (last - start),
    p99ms: intervals[Math.ceil(intervals.length * .99) - 1], maxMs: intervals.at(-1),
    jsHeapBytes: { start: heapStart, peak: heapPeak, end: heapEnd },
    ticks, peakBodies, peakMeshMs, ...(destroy ? { destroyed, changes, rebuilt } : { meters }),
  };
}

async function run(browser, destroy) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => { if (/^https?:/.test(request.url())) errors.push(request.url()); });
  try {
    await page.goto(url.href);
    const canvas = page.locator('canvas[data-ready]');
    await canvas.waitFor({ timeout: 60000 });
    const info = await canvas.evaluate(c => ({ ...c.dataset, width: c.width, height: c.height }));
    assert.equal(info.ready, 'true', errors.join('\n'));
    assert.equal(info.quality, 'low', '未启用低画质');
    assert.ok(['webgpu', 'webgl2'].includes(info.backend));
    if (values.webgl) assert.equal(info.backend, 'webgl2');
    const rearm = async () => {
      await page.keyboard.up('f');
      await page.keyboard.press('2');
      await page.keyboard.down('f');
    };
    await page.exposeFunction('rearm', rearm);
    await page.evaluate(async destroy => {
      const g = window.preview;
      Object.assign(g.player, { x: destroy ? -6.4 : 17, y: destroy ? .15 : 0, z: destroy ? 10.25 : 0,
        yaw: Math.PI / 2, pitch: 0, grounded: true, vy: 0 });
      const start = performance.now();
      while (performance.now() - start < 2000) await new Promise(requestAnimationFrame);
    }, destroy);
    if (destroy) await rearm();
    else await page.keyboard.down('w');
    const result = await page.evaluate(sample, { destroy, seconds });
    await page.keyboard.up(destroy ? 'f' : 'w');
    assert.deepEqual(errors, []);
    assert.ok(result.ticks > 0 && Number.isFinite(result.peakBodies) && Number.isFinite(result.peakMeshMs));
    if (destroy) {
      assert.ok(result.destroyed > 0, '没有实际破坏构件');
      assert.ok(result.rebuilt >= (values.smoke ? 1 : 9), '连续破坏过程中未按预期重建街区');
    } else assert.ok(result.meters > seconds, '玩家没有持续沿街移动');
    return { info, ...result };
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || 'chrome', args: ['--enable-precise-memory-info'],
});
try {
  console.log(values.smoke ? '快速烟测，不作性能验收' : '低画质基准', browser.version(),
    { seconds, rounds, viewport: '1280×720', warmup: 2 });
  for (const destroy of [false, true]) {
    const name = destroy ? '连续破坏' : '街道探索';
    const samples = [];
    for (let round = 1; round <= rounds; round++) {
      const result = await run(browser, destroy);
      samples.push(result);
      console.log(name, round, JSON.stringify(result));
    }
    const fps = samples.reduce((sum, r) => sum + r.frames, 0) / samples.reduce((sum, r) => sum + r.seconds, 0);
    console.log(name, '平均帧率', fps.toFixed(2));
    if (!values.smoke && fps < 30) process.exitCode = 1;
  }
} finally {
  await browser.close();
}
