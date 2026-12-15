import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

// 新工程的类型配置不可改变旧版 esbuild 的编译语义。
const legacy = await build({entryPoints: ['src/main.js'], bundle: true, platform: 'browser', target: 'es2021',
  minify: true, write: false, legalComments: 'inline', charset: 'utf8'});
assert.ok((await readFile('纽约街角.html', 'utf8')).includes(legacy.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')),
  '原型构建结果已改变');

await mkdir('checks', {recursive: true});
const dir = await mkdtemp('checks/preview-');
const url = pathToFileURL('纽约街角-预览.html');
async function rebuild(page) {
  await page.evaluate(() => Promise.race([
    window.preview.rebuild(),
    new Promise((_, reject) => setTimeout(() => reject(new Error(JSON.stringify({
      sign: window.preview.sign, player: window.preview.player, tick: window.preview.tick,
      status: document.querySelector('#save-message').textContent,
    }))), 10000)),
  ]));
}
async function walk(page, touch) {
  const initial = await page.evaluate(() => window.preview.player);
  if (touch) {
    const session = await page.context().newCDPSession(page);
    const { x, y, width } = await page.locator('#stick').boundingBox();
    const tap = (type, touchPoints) => session.send('Input.dispatchTouchEvent', {type, touchPoints});
    const stick = {x: x + width / 2, y: y + 15, id: 0};
    await tap('touchStart', [stick, {x: 320, y: 380, id: 1}]);
    await tap('touchMove', [stick, {x: 238, y: 384, id: 1}]);
    await page.waitForFunction(x => Math.abs(window.preview.player.x - x) > .45, initial.x);
    await tap('touchEnd', []);
  } else {
    await page.keyboard.down('KeyW');
    await page.keyboard.down('ArrowLeft');
    await page.waitForFunction(x => Math.abs(window.preview.player.x - x) > .4, initial.x);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ArrowLeft');
  }
  const moved = await page.evaluate(() => window.preview.player);
  assert.ok(Math.abs(moved.yaw - initial.yaw) > .1);
  assert.ok(Math.hypot(moved.x - initial.x, moved.z - initial.z) > .4);
  return initial;
}
const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome'});
try {
  console.log('浏览器', browser.version(), '截图', dir);
  for (const backend of ['webgpu', 'webgl2']) for (const [width, height] of [[1280, 720], [390, 844]]) {
    const page = await browser.newPage({viewport: {width, height}, hasTouch: width < height, offline: true});
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()); });
    try {
      url.hash = backend === 'webgpu' ? 'check' : 'check&webgl';
      await page.goto(url.href);
      const canvas = page.locator('canvas');
      await page.waitForSelector('canvas[data-ready]', {timeout: 60000});
      const info = await canvas.evaluate(el => ({...el.dataset}));
      console.log(width, height, info);
      assert.equal(info.ready, 'true', errors.join('\n'));
      assert.equal(info.backend, backend, '实际渲染后端不符');
      if (backend === 'webgpu') assert.equal(info.fallback, 'false', '未确认硬件 WebGPU');
      const path = `${dir}/${backend}-${width}.png`;
      const image = PNG.sync.read(await canvas.screenshot({path}));
      assert.equal(image.width * image.height, width * height);
      assert.ok(new Set(image.data).size > 180, '画布为空或色彩异常');
      const initial = await walk(page, width < height);
      const moved = PNG.sync.read(await canvas.screenshot({path: path.replace('.png', '-walk.png')}));
      let changed = 0;
      for (let i = 0; i < image.data.length; i += 4) {
        if (Math.abs(moved.data[i] - image.data[i]) > 18) changed++;
      }
      console.log('移动后变化像素', changed);
      assert.ok(changed > width * height * .15);
      await page.locator('#pause').click();
      await page.locator('#home').click();
      assert.deepEqual(await page.evaluate(() => window.preview.player), initial);
      await page.evaluate(() => Object.assign(window.preview.player,
        {x: -15.75, y: .15, z: 6, yaw: Math.PI, pitch: .08}));
      await page.keyboard.down('Shift');
      await page.keyboard.down('w');
      await page.waitForFunction(() => window.preview.player.z > 9);
      await canvas.screenshot({path: path.replace('.png', '-stair.png')});
      await page.waitForFunction(() => window.preview.player.z > 18 && window.preview.player.y > 3.94);
      await page.keyboard.up('w');
      await page.keyboard.down('s');
      await page.waitForFunction(() => window.preview.player.z < 7 && window.preview.player.y < .16);
      await page.keyboard.up('s');
      await page.keyboard.up('Shift');
      await page.evaluate(() => Object.assign(window.preview.player,
        {x: -13.5975, y: .15, z: 8.35, yaw: -2.45, pitch: -.08}));
      await canvas.screenshot({path: path.replace('.png', '-deli.png')});
      await page.evaluate(() => Object.assign(window.preview.player,
        {x: -6.25, y: .15, z: 8.6, yaw: Math.PI / 2, pitch: 0}));
      for (let i = 1; i <= 2; i++) {
        if (width < height) await page.locator('#use').tap();
        else await page.keyboard.press('f');
        await page.waitForFunction(n => window.preview.marks.get('shell/east/pane/0')?.amount === n, i);
      }
      assert.ok(await page.evaluate(() => window.preview.missing.has('shell/east/pane/0')));
      await page.keyboard.press('2');
      await page.evaluate(() => { window.preview.player.z = 10.3; });
      await page.keyboard.down('f');
      await page.waitForFunction(() => window.preview.marks.size > 1);
      await page.keyboard.up('f');
      await canvas.screenshot({path: path.replace('.png', '-open.png')});
      await page.evaluate(() => Object.assign(window.preview.player,
        {x: -5.6, y: .15, z: 6.77, yaw: Math.PI / 2, pitch: Math.atan2(2.71, 2.42)}));
      await page.keyboard.press('3');
      await page.keyboard.down('f');
      await page.waitForFunction(() => window.preview.sign.held);
      await page.evaluate(() => { window.preview.player.yaw = 0; });
      await page.waitForFunction(() => window.preview.sign.z < 5.25);
      await canvas.screenshot({path: path.replace('.png', '-grip.png')});
      await page.keyboard.up('f');
      await page.waitForFunction(() => !window.preview.sign.held);
      await rebuild(page);
      if (await page.locator('dialog').isVisible()) await page.locator('#resume').click();
      await page.evaluate(() => Object.assign(window.preview.player,
        {x: -5.6, y: .15, z: 6.77, yaw: Math.PI / 2, pitch: Math.atan2(2.71, 2.42)}));
      await page.keyboard.press('3');
      await page.keyboard.press('f');
      await page.waitForFunction(() => window.preview.missing.has('shell/canopy'));
      await rebuild(page);
      assert.ok(await page.evaluate(() => !window.preview.sign.detached && !window.preview.missing.size));
      assert.deepEqual(errors, []);
    } finally {
      if (errors.length) console.error(errors);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
