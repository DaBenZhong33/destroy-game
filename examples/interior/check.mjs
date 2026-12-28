import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';
import {catalog} from '../../src/game/interior/furniture.ts';

const dir = fileURLToPath(new URL('checks/', import.meta.url));
await mkdir(dir, {recursive:true});
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
try {
  for (const [width,height] of [[1280,720], [390,844]]) {
    const page = await browser.newPage({viewport:{width,height}, hasTouch:width < height, offline:true});
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()); });
    await page.goto(new URL('index.html', import.meta.url).href);
    const canvas = page.locator('canvas[data-ready=true]');
    const press = id => width < height ? page.tap('#'+id) : page.click('#'+id);
    async function inspect(name, before) {
      await page.screenshot({path:dir + width + '-' + name + '.png'});
      assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth && document.body.scrollHeight <= innerHeight));
      const image = PNG.sync.read(await canvas.screenshot());
      if (before) assert.equal(before.data.length, image.data.length);
      let dark = 0, diff = 0;
      for (let i=0; i<image.data.length; i+=4) {
        if (image.data[i] < 165) dark++;
        if (before && Math.abs(image.data[i]-before.data[i]) > 24) diff++;
      }
      assert(dark > image.width * image.height * .007, name + ' 三维视图像素不足');
      if (before) assert(diff > 80, name + ' 视图未变化');
      console.log(width, height, name, '深色像素', dark, '变化像素', diff);
      return image;
    }
    assert.deepEqual(errors, []);
    assert.equal(await page.locator('#building option').count(), 20);
    const floor = await inspect('floor');
    await press('routes');
    await inspect('routes', floor);
    await page.selectOption('#building', 'b15298-v1');
    await page.selectOption('#level', '1');
    assert.match(await page.textContent('#title'), /商铺.*推断/);
    assert(await page.locator('#diagnostics').isHidden());
    assert.match(await page.textContent('#stats'), /6 间/);
    await inspect('narrow');
    await page.selectOption('#building', 'b1158170-v1');
    assert.equal(await page.locator('#level option').count(), 16);
    await page.selectOption('#level', '16');
    await page.selectOption('#use', 'office');
    assert.match(await page.textContent('#title'), /办公室.*测试/);
    await inspect('office');
    await press('library');
    assert.equal(await page.locator('#product option').count(), Object.keys(catalog).length);
    await page.selectOption('#product', 'desk');
    assert.match(await page.textContent('#detail'), /正面净空/);
    const model = await inspect('desk');
    await press('right');
    await inspect('rotated', model);
    await press('reset');
    await press('next');
    assert.notEqual(await page.inputValue('#product'), 'desk');
    await press('layout');
    assert.equal(await page.inputValue('#level'), '16');
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log('离线查看器通过', browser.version(), dir);
} finally {
  await browser.close();
}
