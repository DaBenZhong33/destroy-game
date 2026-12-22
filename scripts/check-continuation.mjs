import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const url = pathToFileURL('纽约街角-预览.html');
url.hash = 'check';
const temp = await realpath(tmpdir());
const profile = await mkdtemp(join(temp, 'orchard-test-'));
const errors = [];
let boots = 0;

// 每次均完整退出持久化上下文及其浏览器进程，只复用本次测试创建的用户目录。
async function session(run) {
  const context = await chromium.launchPersistentContext(profile, {
    channel: process.env.BROWSER_CHANNEL || 'chrome', offline: true, acceptDownloads: true,
    viewport: { width: 1280, height: 720 },
  });
  const page = context.pages()[0] ?? await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  context.on('request', request => { if (/^https?:/.test(request.url())) errors.push(request.url()); });
  try {
    await page.goto(url.href);
    await page.locator('canvas[data-ready=true]').waitFor({ timeout: 60000 });
    const databases = await page.evaluate(async () => (await indexedDB.databases()).map(db => db.name));
    assert.ok(databases.includes('nyc-orchard-v2') && !databases.includes('nyc-orchard'), '独立存档库异常');
    console.log('离线启动', ++boots, context.browser()?.version(), await page.locator('canvas').getAttribute('data-backend'));
    await run(page);
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error('续玩验证失败', errors, await state(page).catch(() => undefined));
    throw error;
  } finally {
    await context.close();
  }
}

function state(page) {
  return page.evaluate(() => {
    const { sign, generation, missing, cuts, surfaces } = window.preview;
    return {
      sign, generation,
      awning: surfaces.filter(p=>p.material==='fabric' && p.x>-9 && p.x<-7.6 && p.z<7.7)
        .map(({id,x,y,z,width,height,depth,color,slope})=>({id,x,y,z,width,height,depth,color,slope}))
        .sort((a,b)=>a.x-b.x || a.y-b.y || a.z-b.z),
      cuts: [...cuts].sort(([a], [b]) => a.localeCompare(b)),
      missing: [...missing].sort(), message: document.querySelector('#save-message')?.textContent,
    };
  });
}

function sameScene(actual, expected) {
  assert.deepEqual(actual.cuts, expected.cuts, '体素切口不同');
  assert.deepEqual(actual.missing, expected.missing, '破损分件不同');
  assert.deepEqual(actual.awning, expected.awning, '条纹雨棚的形状、颜色或缺口不同');
  for (const key of ['detached', 'held', 'sleeping']) assert.equal(actual.sign[key], expected.sign[key], key);
  for (const key of ['x', 'y', 'z', 'qx', 'qy', 'qz', 'qw']) {
    assert.ok(Math.abs(actual.sign[key] - expected.sign[key]) < .0001, '侧招姿态不同：' + key);
  }
}

async function message(page, expected) {
  await page.waitForFunction(text => document.querySelector('#save-message')?.textContent === text, expected);
}

async function importFile(page, buffer) {
  const chooser = page.waitForEvent('filechooser');
  await page.click('#save-import');
  await (await chooser).setFiles({ name: '街区进度.json', mimeType: 'application/json', buffer });
}

let pristine, fallen, backup;
try {
  await session(async page => {
    pristine = await state(page);
    assert.deepEqual(pristine.cuts, []);
    assert.ok(!pristine.sign.detached);
    assert.ok(pristine.awning.length && await page.evaluate(() =>
      !preview.blueprint.parts.some(p=>p.id==='shell/canopy')), '条纹布缺失或玻璃托板仍存在');
    await page.evaluate(() => Object.assign(window.preview.player, {
      x: -5.6, z: 6.77, y: .15, yaw: Math.PI / 2, pitch: Math.atan2(4.5 - 1.79, 2.42), vy: 0, grounded: true,
    }));
    await page.keyboard.press('Digit3');
    await page.keyboard.down('KeyF');
    await page.waitForFunction(() => window.preview.sign.held);
    await page.keyboard.up('KeyF');
    await page.waitForFunction(ids => ids.some(id=>preview.cuts.has(id)) && preview.stats().voxels > 0,
      [...new Set(pristine.awning.map(p=>p.id))]);
    await page.waitForFunction(() => preview.stats().stable);
    fallen = await state(page);
    assert.ok(fallen.sign.detached && !fallen.sign.held && fallen.sign.y < pristine.sign.y-.5);
    const volume = boxes => boxes.reduce((v,b)=>v+b.width*b.height*b.depth,0);
    assert.ok(volume(fallen.awning) < volume(pristine.awning), '侧招撞击未切掉条纹布');
    await page.click('#pause');
    await page.click('#save-backup');
    await message(page, '已备份当前进度');
    console.log('释放并撞破雨棚，手动备份', fallen.sign, fallen.missing);
  });

  await session(async page => {
    await message(page, '已恢复上次进度');
    sameScene(await state(page), fallen);
    // 确认击打真实产生切口并等到场景停稳，再直接关闭浏览器，不做第二次备份。
    await page.evaluate(() => Object.assign(preview.player, {
      x: -18.14, y: .15, z: 9.76, yaw: -Math.PI/2, pitch: 0, vy: 0, grounded: true,
    }));
    await page.keyboard.press('Digit1');
    await page.keyboard.press('KeyF');
    await page.waitForFunction(() => preview.cuts.has('120/lobby/west/end@1') && preview.stats().stable);
    await page.waitForFunction(end => preview.tick >= end, await page.evaluate(() => preview.tick + 60));
    const unsaved = await state(page);
    assert.notDeepEqual(unsaved.cuts, fallen.cuts, '未产生新的切口');
    assert.doesNotMatch(unsaved.message, /自动保存/);
  });

  await session(async page => {
    await message(page, '已恢复上次进度');
    sameScene(await state(page), fallen);
    console.log('重开只恢复手动备份，未保存的切口没有写入');
    await page.click('#pause');
    const download = page.waitForEvent('download');
    await page.click('#save-export');
    const stream = await (await download).createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    backup = Buffer.concat(chunks);
    const file = JSON.parse(backup.toString('utf8'));
    assert.equal(file.version, 2);
    assert.equal(file.scene, 'orchard-1');
    assert.equal(file.stress.length, 24);
    for (const key of ['cuts', 'failed', 'rubble']) assert.ok(Array.isArray(file[key]));
    const cuts = new Map();
    for (const {id,...cut} of file.cuts) {
      if (!cuts.has(id)) cuts.set(id, []);
      cuts.get(id).push(cut);
    }
    sameScene({ ...fallen, cuts:[...cuts].sort(([a],[b])=>a.localeCompare(b)), sign: file.sign }, fallen);
    await importFile(page, Buffer.from(JSON.stringify({ ...file, version: 1 })));
    await message(page, '存档无效，当前进度未变。');
    sameScene(await state(page), fallen);
    await page.click('#rebuild');
    await message(page, '街区已重建');
    sameScene(await state(page), pristine);
  });

  await session(async page => {
    sameScene(await state(page), pristine);
    await page.click('#pause');
    await page.click('#save-undo');
    await message(page, '已恢复进度');
    sameScene(await state(page), fallen);
    for (let i = 2; i <= 10; i++) {
      const before = await state(page);
      await page.evaluate(() => window.preview.rebuild());
      await message(page, '街区已重建');
      const reset = await state(page);
      assert.ok(reset.generation > before.generation, '重建未推进场景代次');
      sameScene(reset, pristine);
      if (i === 2) await page.click('#save-restore');
      else if (i === 3) await importFile(page, backup);
      else await page.click('#save-undo');
      await message(page, '已恢复进度');
      sameScene(await state(page), fallen);
    }
    console.log('手动备份、文件往返、拒绝坏档及 10 次重建恢复通过');
  });

  await session(async page => {
    await message(page, '已恢复上次进度');
    sameScene(await state(page), fallen);
    console.log('从撤销后恢复的进度继续，完整关闭后重开', boots - 1, '次，未请求网络');
  });
} finally {
  const resolved = await realpath(profile);
  assert.ok(resolved === profile && dirname(resolved) === temp && basename(resolved).startsWith('orchard-test-'));
  await rm(resolved, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
