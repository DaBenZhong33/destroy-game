import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { fixedStreetPreview } from './fixed-street-preview.mjs';
import { sampleScene } from '../src/game/city/types.ts';

const { values } = parseArgs({ options: {
  baseline: { type: 'boolean' },
  smoke: { type: 'boolean' }, single: { type: 'boolean' }, webgl: { type: 'boolean' }, sample: { type: 'boolean' },
} });
const seconds = values.smoke ? 5 : 60, rounds = values.smoke || values.single ? 1 : 3;
const limits = { avgFPS: 30, p99ms: 66.7, maxMs: 500 };
const scenarios = { explore: '街道探索', rebuild: '周期重建连续破坏', sustained: '不重建持续拆除' };
const channel = process.env.BROWSER_CHANNEL || 'chrome';
if (values.baseline) assert.ok(values.sample, '--baseline 仅用于实楼固定街具对照');
const url = pathToFileURL(values.baseline ? await fixedStreetPreview() : '纽约街角-预览.html');
const previewSha256 = createHash('sha256').update(await readFile(url)).digest('hex');
const layout = values.baseline ? 'orchard20-2' : values.sample ? sampleScene : 'orchard-1';
url.hash = 'check&low' + (values.sample ? '&sample' : '') + (values.webgl ? '&webgl' : '');

async function sample({ scenario, seconds, sampleStreet }) {
  const destroy = scenario !== 'explore';
  const g = window.preview;
  const generation = g.generation;
  const frame = () => new Promise(requestAnimationFrame);
  const heap = () => performance.memory?.usedJSHeapSize ?? null;
  const intervals = [];
  const heapStart = heap();
  const timings = {};
  let heapPeak = heapStart, peakBodies = 0, peakMeshMs = 0, peakActive = 0, peakActiveVoxels = null;
  let emittedVoxels = 0, previousVoxels = 0, lastChange = 0;
  let rebuilt = 0, destroyed = 0, changes = 0, meters = 0, ticks = 0;
  let previousX = g.player.x, previousTick = g.tick;
  let previousMissing = g.missing.size, previousCuts = g.cuts.size;
  const fronts = new Set();
  let lastFrontChange = 0, frontCuts = 0;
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
    peakActive = Math.max(stats.active, peakActive);
    if (stats.activeVoxels !== undefined) peakActiveVoxels = Math.max(stats.activeVoxels, peakActiveVoxels ?? 0);
    emittedVoxels += stats.voxels >= previousVoxels ? stats.voxels - previousVoxels : stats.voxels;
    previousVoxels = stats.voxels;
    for (const [key, ms] of Object.entries(stats.timings ?? {})) (timings[key] ??= []).push(ms);
    peakMeshMs = Math.max(stats.meshMs, peakMeshMs);
    if (heapStart !== null) heapPeak = Math.max(heapPeak, heap());
    ticks += Math.max(0, g.tick - previousTick);
    previousTick = g.tick;
    if (destroy) {
      if (failure) throw failure;
      if (g.cuts.size > previousCuts || g.missing.size > previousMissing) lastChange = t;
      // 道路、街具也可受击。另查实楼新切口，不能用地面损伤证明后半程仍在拆楼。
      if (sampleStreet && g.cuts.size !== previousCuts) {
        let count = 0;
        for (const id of g.cuts.keys()) {
          if (!id.startsWith('front/b')) continue;
          count++;
          fronts.add(id.slice(6, id.lastIndexOf('/')));
        }
        if (count > frontCuts) lastFrontChange = t;
        frontCuts = count;
      }
      destroyed += Math.max(0, g.missing.size - previousMissing);
      changes += Math.max(0, g.cuts.size - previousCuts);
      previousMissing = g.missing.size;
      previousCuts = g.cuts.size;
      if (scenario === 'rebuild' && !pending && t >= nextReset && seconds - t > 1) {
        nextReset += resetPeriod;
        // 重建期间仍连续采样 rAF；不能把异步等待误算成一帧卡顿或漏掉实际卡顿。
        pending = g.rebuild().then(async () => {
          rebuilt++;
          await window.rearm();
        }).catch(error => { failure = error; }).finally(() => { pending = undefined; });
      }
      if (scenario === 'rebuild') {
        Object.assign(g.player, { x: -6.4, y: .15, z: 10.25 + Math.sin(t * 1.65) * 1.75,
          yaw: Math.PI / 2, pitch: .28 * Math.sin(t * 2.7), grounded: true, vy: 0 });
      } else {
        // 沿东墙向街口移动，转向正面连续扫过整栋楼和相邻店铺，避免后半程只对空洞开火。
        const path = 33 * t / seconds;
        const pose = path < 12 ? { x: -5.7, z: 18 - path, yaw: Math.PI / 2 }
          : { x: -7.9 - (path - 12), z: 5.7, yaw: Math.PI };
        Object.assign(g.player, pose, { y: .15, pitch: .16 + .64 * Math.sin(t * 2.7), grounded: true, vy: 0 });
      }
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
  const timingsMs = {};
  for (const [key, samples] of Object.entries(timings)) {
    samples.sort((a, b) => a - b);
    timingsMs[key] = { mean: samples.reduce((sum, n) => sum + n, 0) / samples.length,
      p99: samples[Math.ceil(samples.length * .99) - 1], max: samples.at(-1) };
  }
  return {
    seconds: (last - start) / 1000, frames: intervals.length, avgFPS: intervals.length * 1000 / (last - start),
    p99ms: intervals[Math.ceil(intervals.length * .99) - 1], maxMs: intervals.at(-1),
    jsHeapBytes: { start: heapStart, peak: heapPeak, end: heapEnd },
    ticks, peakBodies, peakActive, emittedVoxels, peakActiveVoxels, peakMeshMs, timingsMs,
    generations: g.generation - generation, ...(destroy ? { destroyed, changes, rebuilt, lastChange } : { meters }),
    ...(destroy && sampleStreet ? { fronts: [...fronts].sort(), lastFrontChange } : {}),
  };
}

async function run(browser, scenario) {
  const destroy = scenario !== 'explore';
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', request => { if (/^https?:/.test(request.url())) errors.push(request.url()); });
  try {
    await page.goto(url.href);
    const canvas = page.locator('canvas[data-ready]');
    await canvas.waitFor({ timeout: 60000 });
    const info = await canvas.evaluate(c => ({ ...c.dataset, width: c.width, height: c.height, readyMs: performance.now() }));
    assert.equal(info.ready, 'true', errors.join('\n'));
    assert.equal(info.layout, layout, '基准场景不符');
    if (values.sample) {
      const count = await page.evaluate(() => window.preview.blueprint.city.buildings.filter(b => /^b\d+-v1$/.test(b.id)).length);
      assert.equal(count, 20, '实楼样本不完整');
    }
    assert.equal(info.quality, 'low', '未启用低画质');
    assert.equal(info.width, 1280);
    assert.equal(info.height, 720);
    assert.equal(info.backend, values.webgl ? 'webgl2' : 'webgpu', JSON.stringify(info));
    if (!values.webgl) {
      assert.equal(channel, 'chrome', '验收使用本机 Chrome');
      assert.ok(info.adapter && !/swiftshader|llvmpipe|software|warp\b/i.test(info.adapter) &&
        info.fallback === 'false', '需要硬件 WebGPU：' + JSON.stringify(info));
    }
    const rearm = async () => {
      await page.keyboard.up('f');
      await page.keyboard.press('2');
      await page.keyboard.down('f');
    };
    await page.exposeFunction('rearm', rearm);
    await page.evaluate(async scenario => {
      const destroy = scenario !== 'explore';
      const g = window.preview;
      const startPose = scenario === 'sustained' ? { x: -5.7, z: 18 } : { x: destroy ? -6.4 : 17, z: destroy ? 10.25 : 0 };
      Object.assign(g.player, startPose, { y: destroy ? .15 : 0,
        yaw: Math.PI / 2, pitch: 0, grounded: true, vy: 0 });
      const start = performance.now();
      while (performance.now() - start < 2000) await new Promise(requestAnimationFrame);
    }, scenario);
    if (destroy) await rearm();
    else await page.keyboard.down('w');
    const result = await page.evaluate(sample, { scenario, seconds, sampleStreet: !!values.sample });
    await page.keyboard.up(destroy ? 'f' : 'w');
    assert.deepEqual(errors, []);
    assert.ok(result.ticks > 0 && result.jsHeapBytes.peak > 0 &&
      [result.peakBodies, result.peakActive, result.peakMeshMs, result.emittedVoxels].every(Number.isFinite));
    assert.equal(result.generations, result.rebuilt ?? 0, '出现意外重建');
    if (destroy) {
      assert.ok(result.changes > 0, '没有实际切削构件');
      if (values.sample) assert.ok(result.lastFrontChange > seconds / 2, '后半程没有新增实楼切口');
      if (scenario === 'rebuild') assert.equal(result.rebuilt, values.smoke ? 1 : 9, '未按预期重建街区');
      else assert.ok(result.lastChange > seconds / 2, '持续拆除后半程没有新的构件受损');
    } else assert.ok(result.meters > seconds, '玩家没有持续沿街移动');
    return { info, ...result };
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch({ channel, args: ['--enable-precise-memory-info'] });
try {
  const config = { started: new Date().toISOString(), version: browser.version(), channel, layout, previewSha256,
    seconds, rounds, viewport: '1280×720', warmup: 2, limits, diagnostic: rounds !== 3 || !!values.webgl };
  const report = { ...config, runs: [] };
  await mkdir('checks', { recursive: true });
  const file = 'checks/benchmark-' + layout + '-' + config.started.replace(/[:.]/g, '-') + '.json';
  console.log(config.diagnostic ? '诊断采样，不作完整验收' : '硬件 WebGPU 低画质基准', file, config);
  for (const [scenario, name] of Object.entries(scenarios)) {
    for (let round = 1; round <= rounds; round++) {
      const result = await run(browser, scenario);
      const failures = [];
      if (!values.smoke) {
        if (result.avgFPS < limits.avgFPS) failures.push('avgFPS');
        if (result.p99ms > limits.p99ms) failures.push('p99ms');
        if (result.maxMs > limits.maxMs) failures.push('maxMs');
      }
      if (failures.length) process.exitCode = 1;
      report.runs.push({ scenario, round, ...result, failures });
      await writeFile(file, JSON.stringify(report, null, 2) + '\n');
      console.log(name, round, JSON.stringify({ ...result, failures }));
    }
  }
} finally {
  await browser.close();
}
