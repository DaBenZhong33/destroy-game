import {manualBackup} from './manual-backup.mjs';
import {holdFrames} from './fixed-frames.mjs';
import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const url = pathToFileURL('纽约街角-预览.html');
url.hash = process.argv.includes('--webgl') ? 'check&low&webgl' : 'check&low';
const temp = await realpath(tmpdir());
const profile = await mkdtemp(join(temp, 'orchard-rubble-'));

async function session(run) {
  const context = await chromium.launchPersistentContext(profile, {
    channel: process.env.BROWSER_CHANNEL || 'chrome', offline: true, viewport: {width: 1280, height: 720},
  });
  const page = context.pages()[0] ?? await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  try {
    await page.goto(url.href);
    await page.locator('canvas[data-ready=true]').waitFor({timeout: 60000});
    console.log('启动', context.browser()?.version(), await page.locator('canvas').getAttribute('data-backend'));
    await run(page);
    assert.deepEqual(errors, []);
  } catch (e) {
    console.error(errors, await page.evaluate(() => ({player: preview.player, stats: preview.stats(), sign: preview.sign,
      failed: preview.supports.failed.size, message: document.querySelector('#save-message').textContent})));
    throw e;
  } finally {
    await context.close();
  }
}

const ticks = async (page, count) => page.waitForFunction(end => preview.tick >= end,
  await page.evaluate(() => preview.tick) + count);

function state(page) {
  return page.evaluate(() => ({
    cuts: [...preview.cuts], failed: [...preview.supports.failed], stress: [...preview.supports.stress],
    retained: [...preview.supports.retained].map(([id,boxes]) =>
      [id,boxes.map(b => [b.x,b.y,b.z,b.width,b.height,b.depth])]),
    remaining: preview.surfaces.filter(b=>preview.cuts.has(b.id)).map(
      ({id,x,y,z,width,height,depth})=>[id,x,y,z,width,height,depth]).sort(),
    missing: [...preview.missing].sort(),
    rubble: [...preview.debris].map(d => {
      const t = d.body.translation(), q = d.body.rotation();
      return {level: d.level, boxes: d.boxes.map(b => [b.id,b.x,b.y,b.z,b.width,b.height,b.depth]),
        pose: [t.x,t.y,t.z,q.x,q.y,q.z,q.w]};
    }),
  }));
}

// 使用真实接触距离和法向判断上下叠放，排除并排落在街面的碎屑。
async function stack(page) {
  return page.evaluate(() => {
    const pieces = [...preview.debris].filter(d => d.level !== 4);
    for (const lower of pieces) for (const upper of pieces) {
      if (lower.worldCenter.y + .08 > upper.worldCenter.y ||
          lower.worldCenter.distanceTo(upper.worldCenter) > lower.span+upper.span+.04) continue;
      for (let i=0; i<lower.body.numColliders(); i++) for (let j=0; j<upper.body.numColliders(); j++) {
        const contact = lower.body.collider(i).contactCollider(upper.body.collider(j),.025);
        if (contact?.normal1.y > .55) return [lower.boxes[i].id,upper.boxes[j].id];
      }
    }
  });
}

async function play(page) {
  const {keyboard} = page;
  // 坍塌会把玩家向侧面挤开。重开后从车前的空路面步行接近，避免把车身当成残骸。
  await page.evaluate(() => Object.assign(preview.player, {
    x: 1, y: 0, z: 11.8, yaw: Math.PI / 2, pitch: 0, vy: 0, grounded: true,
  }));
  await ticks(page, 5);
  assert.ok(await page.evaluate(() => preview.stats().stable));
  await keyboard.down('KeyW');
  await ticks(page, 150);
  const first = await page.evaluate(() => preview.player.x);
  await ticks(page, 18);
  const next = await page.evaluate(() => preview.player.x);
  await keyboard.up('KeyW');
  assert.ok(first < 0 && Math.abs(next - first) < .01, '应走近残骸并受阻');
  assert.ok(await page.evaluate(() => !preview.blueprint.objects.some(o =>
    Math.abs(o.x - preview.player.x) < o.halfX + .35 && Math.abs(o.z - preview.player.z) < o.halfZ + .35)),
    '阻挡来自街具或车辆');
  console.log('步行受阻', next);

  // 从倒塌后的真实集合选临街残块，只摆机位；对准、夹取和打碎均经过游戏射线。
  const [base,top] = await stack(page);
  const candidates = await page.evaluate(([base,top]) => [...preview.debris].map(d => {
    const b = d.boxes.reduce((a,b) => a.width*a.height*a.depth > b.width*b.height*b.depth ? a : b);
    const {x,y,z} = d.center.clone().set(b.x,b.y,b.z).applyMatrix4(d.matrix);
    return {x,y,z,span:d.span,level:d.level,id:b.id};
  }).filter(d => d.x > -8.5 && d.y < 2 && d.z > 8 && d.z < 19.7 && d.span > .3 && d.span <= 2.85 &&
    d.level < 4 && d.id!==base).sort((a,b) => Number(b.id===top)-Number(a.id===top) || b.y-a.y),[base,top]);
  await keyboard.press('Digit3');
  let piece;
  for (const target of candidates) {
    await page.evaluate(({x,y,z}) => Object.assign(preview.player, {
      x:x+3.8, y:0, z, yaw:Math.PI/2, pitch:Math.atan2(y-1.79,3.8), vy:0, grounded:true,
    }), target);
    await ticks(page, 5);
    // 先拿上层，避免把被压在底部的支点当成可自由提起的残块。
    if (!await page.evaluate(id => preview.stats().stable && preview.target(2)?.id===id,target.id)) continue;
    await keyboard.down('KeyF');
    await ticks(page, 3);
    if (await page.evaluate(() => preview.stats().held)) {
      const picked = await page.evaluateHandle(() => [...preview.debris].find(d => d.body.gravityScale() === 0));
      if (await picked.evaluate(d => d && d.level < 4 && d.span > .3)) {
        piece = picked;
        break;
      }
      await picked.dispose();
    }
    await keyboard.up('KeyF');
    await page.waitForFunction(() => preview.stats().stable);
  }
  assert.ok(piece, '未能夹取临街建筑残块');
  const start = await piece.evaluate(d => d.body.translation());
  await keyboard.down('KeyS');
  await keyboard.down('ArrowUp');
  await ticks(page, 18);
  await keyboard.down('ArrowRight');
  await ticks(page, 26);
  await keyboard.up('ArrowUp');
  await keyboard.up('KeyS');
  await keyboard.up('ArrowRight');
  await ticks(page, 25);
  const end = await piece.evaluate(d => d.body.translation());
  const distance = Math.hypot(end.x-start.x,end.y-start.y,end.z-start.z);
  assert.ok(distance > 1, '夹爪没有搬离残块：'+await piece.evaluate(d=>d.boxes[0].id)+' '+distance);
  console.log('夹取并搬动', await piece.evaluate(d => d.boxes[0].id), distance.toFixed(2), '米');
  await keyboard.up('KeyF');
  await ticks(page, 2);
  assert.equal(await page.evaluate(() => preview.stats().held), false);
  await keyboard.press('Digit2');
  await piece.evaluate(d => {
    const p = preview.player;
    const b = d.boxes.reduce((a,b) => a.width*a.height*a.depth > b.width*b.height*b.depth ? a : b);
    const c = d.center.clone().set(b.x,b.y,b.z).applyMatrix4(d.matrix);
    p.yaw = Math.atan2(p.x-c.x,p.z-c.z);
    p.pitch = Math.atan2(c.y-p.y-1.64,Math.hypot(c.x-p.x,c.z-p.z));
  });
  await keyboard.press('KeyF');
  await ticks(page, 3);
  assert.equal(await piece.evaluate(d => preview.debris.has(d)), false, '搬离的残块未被继续破坏');
  await keyboard.press('KeyR');
  await page.waitForFunction(() => document.querySelector('#save-message').textContent === '街区已重建');
  await ticks(page, 45);
  assert.deepEqual(await state(page), pristine);
  console.log('继续破坏、运动中重建、重建后无残留通过');
}

let pristine, fallen;
try {
  await session(async page => {
    pristine = await state(page);
    await page.evaluate(() => Object.assign(preview.player,{x:-3.8,y:.15,z:15,yaw:Math.PI/2,pitch:.15}));
    await ticks(page,5);
    assert.ok(await page.evaluate(()=>preview.stats().stable),'拆除机位必须可以安全存档');
    await page.keyboard.press('Digit2');
    await holdFrames(page);
    // 沿东墙下缘拆支点。由受力结果决定何时停手，不等整栋楼自动消失。
    for (const [z,y] of [[15,.9],[13.45,.9],[16.35,.9],[17.8,.9],[15.4,2.8],[13.5,2.8],[18.95,.9],
      [17.9,2.8],[15,4.1],[16.8,4.1],[12,1],[11,2.8]]) {
      await page.evaluate(([z,y]) => {
        const p = preview.player;
        p.yaw = Math.atan2(p.x+7.65,p.z-z);
        p.pitch = Math.atan2(y-p.y-1.64,Math.hypot(p.x+7.65,p.z-z));
      },[z,y]);
      await page.keyboard.press('KeyF');
      await page.evaluate(()=>window.advance(20));
      if (await page.evaluate(() => preview.supports.retained.size > 0 &&
          [...preview.debris].some(d => d.level !== 4 && ['wall','floor'].includes(d.boxes[0].kind)))) {
        await page.evaluate(()=>window.resumeFrames());
        await page.waitForFunction(() => preview.stats().stable);
        if (await stack(page)) break;
        await holdFrames(page);
      }
    }
    await page.evaluate(()=>window.resumeFrames?.());
    assert.ok(await page.evaluate(() => preview.supports.retained.size > 0), '未产生局部失托');
    await page.waitForFunction(() => preview.stats().stable);
    console.log('全部残骸停止', await page.evaluate(() => preview.stats()));
    await manualBackup(page);
    fallen = await state(page);
    assert.ok(fallen.cuts.length && fallen.rubble.length && fallen.failed.length > 0 && fallen.failed.length < 24);
    const pair = await stack(page);
    assert.ok(pair,'没有真实上下叠放的残块');
    await ticks(page, 90);
    assert.deepEqual(await state(page),fallen,'停手并稳定后仍有坍塌或残骸移动');
    console.log('稳定后手动备份', fallen.cuts.length, '处局部损伤，', fallen.rubble.length, '件残骸，堆叠',pair);
  });
  await session(async page => {
    const restored = await state(page);
    assert.equal(restored.rubble.length, fallen.rubble.length);
    for (const [i,d] of restored.rubble.entries()) {
      const saved = fallen.rubble[i];
      assert.equal(d.level, saved.level);
      assert.deepEqual(d.boxes, saved.boxes);
      assert.ok(d.pose.every((n,j) => Math.abs(n - saved.pose[j]) < .0001), '残骸姿态不同：' + i);
    }
    for (const key of ['cuts','failed','stress','missing','retained','remaining']) assert.deepEqual(restored[key], fallen[key], key);
    assert.ok(await stack(page),'重开后堆叠不再接触');
    console.log('完整关闭并重新打开后，损伤、分区及全部残骸一致');
    await play(page);
  });
} finally {
  const resolved = await realpath(profile);
  assert.ok(resolved === profile && dirname(resolved) === temp && basename(resolved).startsWith('orchard-rubble-'));
  await rm(resolved, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}
