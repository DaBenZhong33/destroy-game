import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp} from 'node:fs/promises';

await mkdir('checks/workshop',{recursive:true});
const out = await mkdtemp('checks/workshop/asset-');
const portal = out+'/portal.voxel.json';
execFileSync(process.execPath,['scripts/bake-model.mjs','examples/portal.obj',portal,'examples/portal.recipe.json']);

// 无预设断面或专用数据的普通 OBJ。
const crate = Buffer.from(`o Crate
v 0 0 0
v 1 0 0
v 1 1 0
v 0 1 0
v 0 0 1
v 1 0 1
v 1 1 1
v 0 1 1
f 4 3 2 1
f 5 6 7 8
f 1 2 6 5
f 4 8 7 3
f 1 5 8 4
f 2 3 7 6
`);
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
async function check(width,height) {
  const touch = width<height;
  const page = await browser.newPage({offline:true,hasTouch:touch,viewport:{width,height}});
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console', m=>{ if (m.type()==='error') errors.push(m.text()); });
  const url = pathToFileURL('纽约街角-预览.html');
  url.hash = touch ? 'check&webgl' : 'check';
  const ready = ()=>page.waitForSelector('canvas[data-ready=true]');
  const click = selector=>page.locator(selector).click();
  async function change(selector) {
    const loaded = page.waitForEvent('load');
    await click(selector);
    await loaded;
    await ready();
  }
  async function shot(name) {
    const png = PNG.sync.read(await page.screenshot({path:`checks/workshop/${width}-${name}.png`}));
    assert.ok(new Set(png.data).size>130);
    return png.data;
  }
  try {
    await page.goto(url.href);
    await ready();
    await click('#pause');
    await click('#model-import');
    await page.locator('#model-file').setInputFiles({name:'普通模型.obj',mimeType:'text/plain',buffer:crate});
    await page.locator('#model-rules select').selectOption('wood');
    await page.locator('#model-pitch').selectOption('0.15');
    await shot('import');
    await change('#model-start');
    assert.equal(await page.evaluate(()=>preview.surfaces.every(p=>p.material==='wood' && p.grid.pitch===.15)),true);
    await page.keyboard.down('w');
    await page.waitForFunction(()=>preview.player.z<4.6);
    await page.keyboard.up('w');
    if (touch) await page.locator('#use').tap();
    else await page.mouse.click(width/2,height/2,{button:'right'});
    await page.waitForFunction(()=>preview.cuts.size>0);
    if (!touch) assert.equal(await page.evaluate(()=>preview.stats().voxels),1);
    await page.waitForFunction(()=>document.querySelector('#save-message').textContent==='进度已自动保存');
    const cuts = await page.evaluate(()=>[...preview.cuts]);
    await shot('obj');
    await click('#pause');
    await change('#model-city');
    assert.ok(await page.evaluate(()=>!preview.blueprint.yard && !preview.cuts.size));
    await click('#pause');
    await click('#model-import');
    await change('#model-recent');
    assert.deepEqual(await page.evaluate(()=>[...preview.cuts]),cuts);
    await click('#pause');
    await click('#model-import');
    await click('#model-example');
    await click('#model-start');
    await change('#model-confirm');
    assert.equal(await page.evaluate(()=>preview.cuts.size),0);
    assert.ok(await page.evaluate(()=>new Set(preview.surfaces.map(p=>p.material)).size)>=5);
    const before = await shot('tower');
    await page.keyboard.press('2');
    if (touch) await page.locator('#use').tap();
    else await page.keyboard.press('f');
    await page.waitForFunction(()=>preview.cuts.size>0);
    const after = await shot('hit');
    let pixels=0;
    for (let i=0;i<before.length;i+=4) if (Math.abs(before[i]-after[i])>18) pixels++;
    assert.ok(pixels>1200);
    console.log(width,'变化像素',pixels,await page.evaluate(()=>preview.stats()));
    await page.evaluate(()=>preview.rebuild());
    assert.equal(await page.evaluate(()=>preview.cuts.size+preview.missing.size+preview.debris.size),0);
    await click('#pause');
    await click('#model-import');
    await page.locator('#model-file').setInputFiles(portal);
    await click('#model-start');
    await change('#model-confirm');
    assert.deepEqual(await page.evaluate(()=>[
      preview.surfaces.filter(p=>p.protected && p.anchor && p.material==='concrete').length,
      preview.surfaces.filter(p=>p.material==='wood').length,
      preview.surfaces.filter(p=>p.material==='brick').length,
    ]),[2,1,2]);
    await shot('portal');
    assert.deepEqual(errors,[]);
  } finally {
    if (errors.length) console.error(errors);
    await page.close();
  }
}
try {
  await check(1280,720);
  await check(390,844);
} finally { await browser.close(); }
