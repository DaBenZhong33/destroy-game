import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const webgl = process.argv.includes('--webgl');
const stress = process.argv.includes('--stress');
const cycles = stress ? 9 : 3;
const url = pathToFileURL('纽约街角-预览.html');
url.hash = webgl ? 'check&steps&webgl' : 'check&steps';

// 固定步隔离输入顺序与机器负载。即使挥空，落锤也会在检查模式下写入 lastStrike。
async function read(page, steps = 0) {
  return page.evaluate(n => {
    if (n) preview.advance(n);
    const {x,y,z,yaw,pitch} = preview.player;
    return {x,y,z,yaw,pitch, struck: Object.hasOwn(preview, 'lastStrike')};
  }, steps);
}

function check(actual, initial, reason, yaw = 0, pitch = 0) {
  assert.equal(actual.struck, false, reason + '：误触发攻击');
  for (const key of ['x','y','z','yaw','pitch']) {
    const delta = actual[key] - initial[key];
    const expected = key === 'yaw' ? yaw : key === 'pitch' ? pitch : 0;
    assert.ok(Math.abs(delta - expected) < 1e-6, `${reason}：${key} 变化 ${delta}，预期 ${expected}`);
  }
}

async function desktop(page) {
  const {mouse,keyboard} = page;
  const initial = await read(page, 1);
  await mouse.move(640, 360);
  await mouse.down({button:'middle'});
  await mouse.move(740, 280);
  check(await read(page, 1), initial, '中键拖动', -.22, .132);
  await mouse.move(640, 360);
  await mouse.up({button:'middle'});
  await mouse.move(500, 220);
  check(await read(page, 6), initial, '松手后移动');

  // 等待浏览器真正派发锁定事件，而非仅检查 pointerLockElement 的瞬时值。
  await page.evaluate(() => {
    window.lookLocked = false;
    document.addEventListener('pointerlockchange', () => {
      window.lookLocked = document.pointerLockElement === document.querySelector('canvas');
    });
  });
  const lock = async () => {
    await mouse.click(640, 360);
    await page.waitForFunction(() => window.lookLocked, null, {timeout:3000}).catch(async err => {
      console.error(await page.evaluate(() => preview.look.slice(-5)));
      throw err;
    });
    check(await read(page, 6), initial, '首次点击仅锁定');
  };
  const turn = (dx, dy, packets) => page.evaluate(({dx,dy,packets}) => {
    const canvas = document.querySelector('canvas');
    for (let i = 0; i < packets; i++) {
      canvas.dispatchEvent(new PointerEvent('pointermove', {
        bubbles:true, pointerType:'mouse', pointerId:1, movementX:dx, movementY:dy,
      }));
    }
  }, {dx,dy,packets});
  for (let i = 0; i < (stress ? 21 : cycles); i++) {
    if (i < cycles) await lock();
    if (!i) {
      await turn(1428, -60, 1);
      check(await read(page, 1), initial, '高速转身', -1428 * .0022, .099);
      check(await read(page, 15), initial, '停手不补转', -1428 * .0022, .099);
      await turn(-119, 5, 12);
      check(await read(page, 1), initial, '分包回正');
    }
    const reason = i < cycles ? ['解锁','暂停','失焦'][i % 3] : ['暂停','失焦'][i % 2];
    const keys = ['ArrowRight','KeyW','KeyF'];
    for (const key of keys) await keyboard.down(key);
    if (reason === '解锁') await page.evaluate(() => document.exitPointerLock());
    if (reason === '暂停') await keyboard.press('KeyP');
    if (reason === '失焦') await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.waitForFunction(() => !window.lookLocked);
    if (reason === '失焦') await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    if (reason === '暂停') {
      assert.ok(await page.locator('dialog').isVisible());
      await keyboard.press('KeyP');
      assert.ok(!await page.locator('dialog').isVisible());
    }
    await mouse.move(480, 250);
    // Playwright 对已按住的键再次 down 会派发 repeat，不能重新激活旧输入。
    for (const key of keys) await keyboard.down(key);
    check(await read(page, 8), initial, `${reason}第 ${i + 1} 轮`);
    for (const key of keys) await keyboard.up(key);
  }
  await keyboard.down('ArrowLeft');
  check(await read(page, 6), initial, '重新按下可转向', .19);
  await keyboard.up('ArrowLeft');
  await keyboard.down('ArrowRight');
  await read(page, 6);
  await keyboard.up('ArrowRight');
  check(await read(page, 3600), initial, '静止一分钟');

  await page.locator('canvas').evaluate(c => { c.requestPointerLock = () => Promise.reject(new Error('denied')); });
  await mouse.move(640,360);
  await mouse.down();
  await mouse.move(690,360);
  await mouse.up();
  check(await read(page, 12), initial, '拒绝锁定仍能拖看且不攻击', -.11);

  await page.evaluate(() => Object.assign(preview.player, {x:-6.25,y:.15,z:8.6,yaw:Math.PI/2,pitch:0}));
  await mouse.click(640, 360, {button:'right'});
  await read(page, 6);
  assert.equal(await page.evaluate(() => preview.lastStrike?.id), 'shell/east/pane/0', '未锁定时右键精凿');
  await read(page, 15);
  await page.evaluate(() => Object.assign(preview.player, {x:-5.35,y:.15,z:13.75,yaw:Math.PI/2,pitch:0}));
  await keyboard.press('Space');
  await keyboard.press('KeyF');
  await read(page, 4);
  const hit = await page.evaluate(() => ({
    tick:preview.tick, contact:preview.lastStrike?.tick, offset:preview.strikeOffset(), vy:preview.player.vy,
  }));
  assert.ok(hit.vy > 0 && hit.tick === hit.contact + 1 && hit.offset <= 1, JSON.stringify(hit));
}

async function touch(page) {
  const session = await page.context().newCDPSession(page);
  const send = (type, touchPoints) => session.send('Input.dispatchTouchEvent', {type,touchPoints});
  const initial = await read(page, 1);
  const {x,y,width} = await page.locator('#stick').boundingBox();
  const stick = {id:0,x:x + width / 2,y:y + 15};
  await page.locator('canvas').evaluate(canvas => {
    canvas.addEventListener('pointerdown', e => { window.lookFinger = e.pointerId; }, {once:true});
  });
  await send('touchStart', [stick, {id:1,x:210,y:400}]);
  await send('touchMove', [stick, {id:1,x:290,y:300}]);
  check({...await read(page), ...await page.evaluate(()=>preview.viewAngles())}, initial, '双指即时转向', -.4, .375);
  await send('touchCancel', []);
  await page.locator('canvas').evaluate(canvas => {
    canvas.dispatchEvent(new PointerEvent('pointermove', {
      bubbles:true, pointerType:'touch', pointerId:window.lookFinger, clientX:90, clientY:500,
    }));
  });
  check(await read(page, 60), initial, '取消后旧触点与摇杆失效', -.4, .375);
  await send('touchStart', [{id:2,x:290,y:300}]);
  await send('touchMove', [{id:2,x:210,y:400}]);
  await send('touchEnd', []);
  check(await read(page, 60), initial, '重新触摸回正');

  const center = {id:3, x:x+width/2, y:y+width/2};
  await send('touchStart', [{...center, y:center.y-3}]);
  check(await read(page, 20), initial, '摇杆中心死区');
  const speed = async (ratio, expected) => {
    await page.evaluate(() => {
      window.steered = false;
      document.querySelector('#stick').addEventListener('pointermove', () => { window.steered = true; }, {once:true});
    });
    await send('touchMove', [{...center,y:center.y-width/2*ratio}]);
    await page.waitForFunction(() => window.steered, null, {timeout:3000});
    assert.equal(await page.locator('#stick.sprint').count(), Number(expected === 6));
    const start = await read(page, 10), end = await read(page, 6);
    const actual = Math.hypot(end.x-start.x,end.z-start.z) * 10;
    assert.ok(Math.abs(actual-expected)<.01, `摇杆 ${ratio}，速度 ${actual}，预期 ${expected}`);
  };
  await speed(.72,3.5);
  await speed(.95,6);
  await send('touchEnd', []);
  const stopped = await read(page, 5);
  check(await read(page, 15), stopped, '触屏制动');
}

const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome'});
try {
  // Chrome 会拒绝同一页面短时间内的第 11 次锁定，分开真实会话。
  for (const run of [...Array(stress ? 6 : 1).fill(desktop), touch]) {
    const hasTouch = run === touch;
    const viewport = hasTouch ? {width:390,height:844} : {width:1280,height:720};
    const page = await browser.newPage({viewport,hasTouch,offline:true});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      await page.goto(url.href);
      const canvas = page.locator('canvas[data-ready]');
      await canvas.waitFor({timeout:60000});
      assert.equal(await canvas.getAttribute('data-ready'), 'true');
      const backend = await canvas.getAttribute('data-backend');
      assert.equal(backend, webgl ? 'webgl2' : 'webgpu');
      await run(page);
      assert.deepEqual(errors, []);
      console.log(backend, hasTouch ? '触控取消与恢复通过' : `键鼠视角 ${cycles} 轮通过`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
