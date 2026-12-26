import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {bladePart} from '../src/game/world/blade.ts';

const backend = process.argv.includes('--webgl') ? 'webgl2' : 'webgpu';
const url = pathToFileURL('纽约街角-预览.html');
url.hash = backend === 'webgpu' ? 'check&steps' : 'check&steps&webgl';

async function checkControls(page, width, height) {
  await page.setViewportSize({width, height});
  const rects = [];
  for (const id of ['stick', 'jump', 'use', 'fine', 'toolbelt']) {
    const box = await page.locator('#' + id).boundingBox();
    assert.ok(box && box.width >= 44 && box.height >= 44, id + ' 触摸区域过小');
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, id + ' 超出屏幕');
    for (const other of rects) {
      assert.ok(box.x >= other.x + other.width || other.x >= box.x + box.width ||
        box.y >= other.y + other.height || other.y >= box.y + box.height,
      [width, height, id, other.id, '重叠'].join(' '));
    }
    rects.push({id, ...box});
  }
}

const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome'});
try {
  const page = await browser.newPage({viewport:{width:320, height:568}, hasTouch:true, offline:true});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url.href);
  const canvas = await page.waitForSelector('canvas[data-ready=true]', {timeout:60000});
  assert.equal(await canvas.getAttribute('data-backend'), backend);
  for (const [width, height] of [[320,568], [568,320], [390,844]]) await checkControls(page, width, height);

  const advance = n => page.evaluate(n => preview.advance(n), n);
  const feedback = () => page.textContent('#tool-feedback');
  const select = async tool => {
    await page.tap('[data-tool="' + tool + '"]');
    await advance(1);
    assert.equal(await page.isVisible('#fine'), tool === 0);
  };
  await page.evaluate(() => {
    Object.assign(preview.player, {x:-5.35, y:.15, z:15.85, yaw:Math.PI/2, pitch:0, vy:0, grounded:true});
    preview.advance(25);
  });
  await select(1);
  await select(2);
  assert.equal(await feedback(), '不可夹取');
  await select(0);
  assert.ok(await page.isVisible('#fine.ready'));
  await page.tap('#fine');
  await advance(18);
  assert.equal(await page.evaluate(() => preview.stats().voxels), 1, '触摸精凿应只移除一格');

  // 采用运动落锤专项的街面机位，抓取与释放都经由触屏使用键。
  await page.evaluate(b => {
    const p = preview.player;
    Object.assign(p, {x:-4.85, y:0, z:2.9, grounded:true, vy:0});
    preview.advance(25);
    p.yaw = Math.atan2(p.x-b.x, p.z-b.z);
    p.pitch = Math.atan2(b.y-p.y-1.64, Math.hypot(p.x-b.x, p.z-b.z));
  }, bladePart);
  await select(2);
  assert.equal(await feedback(), '可夹取');
  const {x, y, width, height} = await page.locator('#use').boundingBox();
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:x+width/2, y:y+height/2, id:1}]});
  await advance(12);
  assert.ok(await page.evaluate(() => preview.sign.held));
  assert.equal(await feedback(), '已夹持');
  await page.keyboard.press('KeyF');
  await advance(1);
  assert.ok(await page.evaluate(() => preview.sign.held), '另一输入源不可重抓或松开触屏夹持');
  await session.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
  await advance(1);
  assert.equal(await page.evaluate(() => preview.sign.held), false);
  assert.equal(await feedback(), '已松开');
  await select(0);
  assert.equal(await feedback(), '');
  assert.deepEqual(errors, []);
  console.log(backend, '触屏工具布局、单格精凿与夹持反馈通过');
} finally {
  await browser.close();
}
