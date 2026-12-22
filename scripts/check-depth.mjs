import assert from 'node:assert/strict';
import {manualBackup} from './manual-backup.mjs';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';

const url = pathToFileURL('纽约街角-预览.html');
const wall = '120/lobby/west/end@1';
const note = '120/lobby/note/1';
const pose = {x: -18.14, y: .15, z: 9.76, yaw: -Math.PI / 2, pitch: 0, vy: 0, grounded: true};
const ticks = async (page, n) => page.waitForFunction(end => preview.tick >= end,
  await page.evaluate(() => preview.tick) + n);

// 沿准星读取实际通行和射线使用的实体表面，检查坑底与背面，而不是只数击打记录。
function section(page) {
  return page.evaluate(({wall, pose}) => {
    const at = preview.surfaces.filter(p => p.id === wall && Math.abs(p.y - pose.y - 1.64) < p.height / 2
      && Math.abs(p.z - pose.z) < p.depth / 2);
    return {
      front: at.length ? Math.min(...at.map(b => b.x - b.width / 2)) : null,
      back: at.length ? Math.max(...at.map(b => b.x + b.width / 2)) : null,
      cuts: preview.cuts.get(wall) ?? [],
    };
  }, {wall, pose});
}

function changed(a, b) {
  let count = 0;
  const radius = Math.min(Math.round(.24 * a.height), a.width / 2);
  for (let y = a.height / 2 - radius; y < a.height / 2 + radius; y++) {
    for (let x = a.width / 2 - radius; x < a.width / 2 + radius; x++) {
      const i = 4 * (y * a.width + x);
      if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i+1] - b.data[i+1])
        + Math.abs(a.data[i+2] - b.data[i+2]) > 24) count++;
    }
  }
  return count;
}

async function check(page, backend) {
  const {width, height} = page.viewportSize();
  const canvas = page.locator('canvas');
  const strike = async () => {
    const chips = await page.evaluate(() => preview.stats().voxels);
    if (width < height) await page.locator('#use').tap();
    else await page.keyboard.press('KeyF');
    await page.waitForFunction(n => preview.stats().voxels > n, chips);
  };
  async function ready() {
    await page.waitForSelector('canvas[data-ready=true]', {timeout: 60000});
    assert.equal(await canvas.getAttribute('data-backend'), backend);
    if (backend === 'webgpu') assert.equal(await canvas.getAttribute('data-fallback'), 'false');
  }
  async function shot(stage) {
    const path = `checks/depth/${backend}-${width}-${stage}.png`;
    const image = PNG.sync.read(await canvas.screenshot({path}));
    assert.equal(image.width * image.height, width * height);
    assert.ok(new Set(image.data).size > 100, '画布为空或颜色异常：' + path);
    return image;
  }

  url.hash = backend === 'webgpu' ? 'check' : 'check&webgl';
  await page.goto(url.href);
  await ready();
  await page.evaluate(p => Object.assign(preview.player, p), pose);
  await ticks(page, 30);
  const original = await section(page);
  assert.ok(Math.abs(original.back - original.front - .14) < 1e-5);
  const before = await shot('before');
  await strike();
  await ticks(page, 5);
  const pit = await section(page);
  assert.ok(pit.front !== null && pit.front > original.front && pit.front < original.back, '首锤应只凿入墙面');
  assert.ok(Math.abs(pit.back - original.back) < 1e-5, '墙背应保持完整');
  const first = pit.cuts[0];
  assert.equal(first.axis, 'x');
  assert.ok(first.depth > 0 && Math.abs(first.x - original.front) < .001);
  assert.ok(Math.abs(first.y - pose.y - 1.64) < .001 && Math.abs(first.z - pose.z) < .001, '落点偏离准星');
  assert.ok(await page.evaluate(() => preview.stats().voxels > 0), '首锤没有产生碎块');
  await manualBackup(page);
  await page.reload();
  await ready();
  await ticks(page, 30);
  assert.deepEqual(await section(page), pit, '重开后凹坑或深度记录改变');
  const dent = await shot('dent');
  let current = pit;
  for (let hit = 2; hit <= 3 && current.front !== null; hit++) {
    const previous = current.front;
    await strike();
    await ticks(page, 30);
    current = await section(page);
    assert.ok(Math.abs(current.cuts.at(-1).x - previous) < .001, '追击应落在原坑底');
    assert.ok(current.front === null || current.front > previous, '同处追击未继续深入');
  }
  assert.equal(current.front, null, '连续敲击后仍未贯通');
  const hole = await shot('hole');
  const diff = [changed(before, dent), changed(dent, hole)];
  console.log(backend, width, '首锤凿入厘米', ((pit.front-original.front)*100).toFixed(2),
    '贯通锤数', current.cuts.length, '准星附近像素变化', diff);
  assert.ok(diff.every(n => n > 200), '凹坑或贯通未在画布上呈现');

  // 靠近洞口，使走廊对面的便签进入三米锤击范围。
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => preview.player.x > -17.61);
  await page.keyboard.up('KeyW');
  await strike();
  await ticks(page, 5);
  assert.ok(await page.evaluate(id => {
    const original = preview.blueprint.parts.find(b => b.id === id);
    const volume = b => b.width*b.height*b.depth;
    return preview.cuts.has(id) && preview.surfaces.filter(b => b.id === id)
      .reduce((total,b) => total+volume(b),0) < volume(original);
  }, note), '未能穿洞切除对面的便签材料');
}

const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome'});
try {
  for (const backend of ['webgpu', 'webgl2']) for (const [width, height] of [[1280,720], [390,844]]) {
    const page = await browser.newPage({viewport: {width, height}, hasTouch: width < height, offline: true});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await check(page, backend);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
