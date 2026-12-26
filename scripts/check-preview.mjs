import assert from 'node:assert/strict';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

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
    await page.waitForFunction(({x,yaw}) => Math.abs(preview.player.x - x) > .4 &&
      Math.abs(preview.player.yaw - yaw) > .1, initial);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ArrowLeft');
  }
  const moved = await page.evaluate(() => window.preview.player);
  assert.ok(Math.abs(moved.yaw - initial.yaw) > .1);
  assert.ok(Math.hypot(moved.x - initial.x, moved.z - initial.z) > .4);
  return initial;
}
async function verticalLook(page, touch) {
  const read = () => page.evaluate(() => ({...preview.player,...preview.viewAngles()}));
  const {pitch: initialPitch, ...initial} = await read();
  const check = async offset => {
    const {pitch, ...rest} = await read();
    assert.ok(Math.abs(pitch - initialPitch - offset) < 1e-6, `俯仰变化 ${pitch - initialPitch}，预期 ${offset}`);
    assert.deepEqual(rest, initial, '上下转动不应改变水平朝向或脚下位置');
  };
  if (touch) {
    const session = await page.context().newCDPSession(page);
    const swipe = (type, y) => session.send('Input.dispatchTouchEvent', {
      type, touchPoints: y === undefined ? [] : [{x: 210, y, id: 1}],
    });
    await swipe('touchStart', 400);
    await swipe('touchMove', 300);
    await check(.375);
    await swipe('touchMove', 400);
    await swipe('touchEnd');
  } else {
    await page.mouse.move(640, 360);
    await page.mouse.down({button: 'middle'});
    await page.mouse.move(640, 260, {steps: 5});
    await check(.165);
    await page.mouse.move(640, 360);
    await page.mouse.up({button: 'middle'});
    await check(0);
    await page.mouse.click(640, 360);
    await page.waitForFunction(() => preview.look.at(-1)?.reason === 'lock');
    await page.mouse.move(640, 260);
    await check(.165);
    await page.mouse.move(640, 360, {steps: 5});
    await page.evaluate(() => document.exitPointerLock());
    await page.waitForFunction(() => preview.look.at(-1)?.reason === 'unlock');
    await page.mouse.move(640, 460);
  }
  await check(0);
  await page.waitForFunction(tick => preview.tick >= tick + 6, await page.evaluate(() => preview.tick));
  await check(0);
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
      const pane = 'shell/east/pane/0';
      const remaining = () => page.evaluate(id => preview.surfaces.filter(b => b.id === id)
        .reduce((volume,b) => volume + b.width*b.height*b.depth, 0), pane);
      let volume = await remaining();
      for (const z of [8.6, 9.17]) {
        const prior = await page.evaluate(({z,pane}) => {
          preview.player.z = z;
          return {cuts:preview.cuts.get(pane)?.length ?? 0, voxels:preview.stats().voxels};
        },{z,pane});
        if (width < height) await page.locator('#use').tap();
        else await page.keyboard.press('f');
        await page.waitForFunction(({pane,prior}) => preview.cuts.get(pane)?.length > prior.cuts &&
          preview.stats().voxels > prior.voxels, {pane,prior});
        const left = await remaining();
        assert.ok(left > 0 && left < volume, '玻璃应局部掉块，未击中的部分保留');
        assert.ok(await page.evaluate(({pane,z}) => !preview.surfaces.some(b => b.id === pane &&
          Math.abs(b.y-1.79) <= b.height/2 && Math.abs(b.z-z) <= b.depth/2), {pane,z}), '切口未打通');
        volume = left;
      }
      await page.keyboard.press('2');
      const prior = await page.evaluate(() => {
        preview.player.z = 10.3;
        return preview.stats().voxels;
      });
      await page.keyboard.down('f');
      await page.waitForFunction(n => preview.cuts.has('shell/east/pane/1') && preview.stats().voxels > n, prior);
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
      assert.ok(await page.evaluate(() => !preview.blueprint.parts.some(p =>
        p.id==='shell/canopy' || (p.material==='glass' && p.height<.1 &&
          Math.abs(p.x+8.02)<p.width/2 && Math.abs(p.z-6.77)<p.depth/2))), '侧招下方不应有玻璃托板');
      await page.keyboard.press('f');
      await page.waitForFunction(() => preview.sign.detached && !preview.sign.held && preview.stats().voxels > 0 &&
        preview.blueprint.parts.some(p=>p.material==='fabric' && p.x>-9 && p.x<-7.6 && p.z<7.7 && preview.cuts.has(p.id)));
      await rebuild(page);
      assert.ok(await page.evaluate(() => !preview.sign.detached && !preview.missing.size && !preview.cuts.size));
      if (await page.locator('dialog').isVisible()) await page.locator('#resume').click();
      await verticalLook(page, width < height);
      assert.deepEqual(errors, []);
    } finally {
      if (errors.length) console.error(errors);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
