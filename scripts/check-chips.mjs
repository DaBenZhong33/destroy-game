import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {prepare, record} from './capture.mjs';

const film = process.argv.includes('--record');
const webgl = process.argv.includes('--webgl');
const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome'});
const page = await browser.newPage({offline: true, viewport: {width: 1280, height: 720}});
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
const wait = ms => page.waitForTimeout(ms);
const press = key => page.keyboard.press(key);

// 仅设置拍摄起点和转头角度。命中、换工具和回退全部走原有键盘输入。
async function aim(yaw, pitch, duration) {
  await page.evaluate(async ([yaw, pitch, duration]) => {
    const p = window.preview.player;
    const {yaw: fromYaw, pitch: fromPitch} = p;
    const start = performance.now();
    while (true) {
      await new Promise(requestAnimationFrame);
      const t = Math.min(1, (performance.now() - start) / duration);
      const w = t * t * (3 - 2 * t);
      p.yaw = fromYaw + (yaw - fromYaw) * w;
      p.pitch = fromPitch + (pitch - fromPitch) * w;
      if (t >= 1) break;
    }
  }, [yaw, pitch, duration]);
}

async function hammer(targets) {
  for (const [yaw, pitch] of targets) {
    await aim(yaw, pitch, 180);
    await press('f');
    await wait(260);
  }
}

async function take(name, x, z, yaw, pitch, play) {
  await page.evaluate(p => Object.assign(window.preview.player, p), {x, z, yaw, pitch, y: .15, vy: 0, grounded: true});
  await press('1');
  await wait(500);
  if (film) {
    const result = await record(page, 'checks/collapse/' + name + '.mp4', play);
    console.log(result);
    assert.ok(result.audio && result.captured > 100);
  } else await play();
  const result = await page.evaluate(() => ({
    cuts: [...window.preview.cuts.keys()], ...window.preview.stats(),
  }));
  console.log(name,result);
  assert.ok(result.voxels>100);
  assert.ok(result.cuts.some(id=>id.startsWith(name==='chips'?'shell/east':'120/stair/')));
  assert.deepEqual(errors, []);
}

try {
  if (film) await prepare(page);
  await page.goto(pathToFileURL('纽约街角-预览.html').href + '#check&low' + (webgl ? '&webgl' : ''));
  await page.waitForSelector('canvas[data-ready=true]');
  const backend = await page.locator('canvas').evaluate(c => c.dataset.backend);
  assert.equal(backend, webgl ? 'webgl2' : 'webgpu');
  console.log(backend);
  await take('chips', -5.35, 13.7, Math.PI / 2, .05, async () => {
    await wait(550);
    await hammer([
      [1.53, .05], [1.42, .03], [1.32, .08], [1.35, .2], [1.46, .22],
      [1.57, .19], [1.61, .07], [1.55, -.07], [1.43, -.12], [1.32, -.08],
    ]);
    await press('2');
    await aim(1.56, .35, 570);
    await press('f');
    await wait(660);
    await page.keyboard.down('s');
    await aim(1.58, -.14, 540);
    await page.keyboard.up('s');
    await wait(1150);
  });
  await page.evaluate(() => window.preview.rebuild());
  await take('stairs', -15.75, 9.6, 2.48, .03, async () => {
    await wait(530);
    await hammer([[2.43, .03], [2.32, .11], [2.21, .06], [2.24, -.08], [2.35, -.14]]);
    await aim(2.91, -.58, 720);
    await hammer([[2.94, -.59], [3.09, -.56], [3.23, -.47], [3.34, -.41], [3.17, -.38]]);
    await press('2');
    await aim(3.06, -.31, 450);
    await press('f');
    await wait(760);
    await aim(2.97, -.48, 560);
    await wait(840);
  });
} finally {
  await browser.close();
}
