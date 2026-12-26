import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';
import {prepare, record} from './capture.mjs';

const url = pathToFileURL('纽约街角-预览.html');
const backend = process.argv.includes('--webgl') ? 'webgl2' : 'webgpu';
const film = process.argv.includes('--record');
url.hash = backend === 'webgpu' ? 'check' : 'check&webgl';
const ticks = async (page, n) => page.waitForFunction(t => preview.tick >= t,
  await page.evaluate(() => preview.tick) + n);

async function check(page, touch) {
  const {width, height} = page.viewportSize();
  const path = `checks/strokes/${backend}-${width}`;
  const canvas = page.locator('canvas');
  if (film && !touch) await prepare(page);
  await page.goto(url.href);
  await page.waitForSelector('canvas[data-ready=true]', {timeout: 60000});
  assert.equal(await canvas.getAttribute('data-backend'), backend);
  if (backend === 'webgpu') assert.equal(await canvas.getAttribute('data-fallback'), 'false');

  // 只摆机位。用页面真实的命中提示采样，避免轮询错过短短几帧的标记。
  await page.evaluate(() => {
    Object.assign(preview.player, {x:-5.35, y:.15, z:13.75, yaw:Math.PI/2, pitch:0, vy:0, grounded:true});
    const reticle = document.querySelector('#reticle');
    window.contacts = [];
    let lit = false;
    new MutationObserver(() => {
      const hit = reticle.classList.contains('hit');
      if (hit && !lit) {
        const blocked = preview.surfaces.some(b => b.id.startsWith('shell/east@') &&
          Math.abs(b.z-13.75) < b.depth/2 && Math.abs(b.y-1.79) < b.height/2);
        contacts.push({tick:preview.tick, blocked, voxels:preview.stats().voxels});
      }
      lit = hit;
    }).observe(reticle, {attributes:true, attributeFilter:['class']});
    document.addEventListener('pointerdown', () => { window.pressedAt = preview.tick; });
  });
  await ticks(page, 30);
  const session = await page.context().newCDPSession(page);
  const button = await page.locator('#use').boundingBox();
  const tap = type => session.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchStart'
    ? [{x:button.x+button.width/2, y:button.y+button.height/2, id:1}] : []});
  const press = () => touch ? tap('touchStart') : page.mouse.down();
  const release = () => touch ? tap('touchEnd') : page.mouse.up();
  if (!touch) {
    await page.mouse.click(width/2,height/2);
    await page.waitForFunction(() => document.pointerLockElement === document.querySelector('canvas'));
    await ticks(page, 10);
    assert.equal(await page.evaluate(() => contacts.length), 0, '进入鼠标锁定时不应落锤');
  }
  const count = () => page.evaluate(() => [...preview.cuts.values()].flat().length);
  const image = async name => PNG.sync.read(await canvas.screenshot({path:path+'-'+name+'.png'}));
  const before = await image('before');
  assert.ok(new Set(before.data).size > 120, '空白画布');

  async function hold() {
    await ticks(page, 24);
    await press();
    await page.waitForFunction(() => contacts.length >= 2, null, {timeout:5000});
    await release();
    await page.screenshot({path:path+'-hit.png'});
    await ticks(page, 30);
  }
  if (film && !touch) {
    const result = await record(page, path+'.mp4', hold);
    console.log(result);
    assert.ok(result.audio && result.captured > 12);
  } else await hold();

  const {contacts, pressedAt, cuts} = await page.evaluate(() => ({
    contacts:window.contacts, pressedAt:window.pressedAt, cuts:preview.cuts.get('shell/east@7'),
  }));
  assert.deepEqual(contacts.map(c => c.blocked), [true,false], '东墙第一击凹陷、第二击贯通');
  assert.ok(contacts[0].voxels > 0 && contacts[1].voxels > contacts[0].voxels, '每次锤击都应产生新的体素散块');
  assert.equal(cuts.length, 2);
  assert.ok(Math.abs(cuts[0].x+7.65)<.001 && Math.abs(cuts[1].x+7.75)<.001, '追击应落在坑底');
  // 每帧最多补六步，画面采样可能比实际命中晚五步。
  const first = contacts[0].tick - pressedAt, interval = contacts[1].tick - contacts[0].tick;
  assert.ok(first >= 4 && first <= 9 && Math.abs(interval - 16) <= 5, '预摆或连击间隔异常');
  const after = await image('hole');
  let changed = 0;
  for (let y = height/2 - 60; y < height/2 + 60; y++) for (let x = width/2 - 60; x < width/2 + 60; x++) {
    const i = 4*(y*width+x);
    if (Math.abs(after.data[i]-before.data[i]) > 15) changed++;
  }
  assert.ok(changed > 300, '准星附近没有可见的破坏');

  // 松手后转向完整砖面；若连击未停止，此处会产生新凹坑。
  await page.evaluate(() => { preview.player.yaw = 2.1; });
  await ticks(page, 35);
  assert.equal(await count(), 2, '松手后仍在敲击');
  await press();
  await page.waitForFunction(() => window.contacts.length === 3, null, {timeout:5000});
  if (touch) await tap('touchCancel');
  else {
    await page.keyboard.press('KeyP');
    await page.locator('dialog[open]').waitFor();
    await page.keyboard.press('KeyP');
    await page.locator('dialog').waitFor({state:'hidden'});
  }
  await ticks(page, 35);
  if (!touch) await release();
  assert.equal(await count(), 3, '触摸取消或退出暂停后仍在敲击');

  await page.evaluate(() => { preview.player.pitch = 1.35; });
  await ticks(page, 15);
  assert.equal(await page.locator('#reticle.ready').count(), 0);
  await press();
  await release();
  await ticks(page, 25);
  assert.equal(await page.evaluate(() => window.contacts.length), 3, '空挥误报命中');
  assert.equal(await count(), 3);
  console.log(backend, width, touch ? '触摸' : '鼠标', {first, interval, changed});
  await session.detach();
}

const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
try {
  for (const [width,height] of [[1280,720],[390,844]]) {
    const page = await browser.newPage({viewport:{width,height}, hasTouch:width<height, offline:true});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await check(page, width<height);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
