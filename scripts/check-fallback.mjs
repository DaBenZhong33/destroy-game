import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { PNG } from 'pngjs';

const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome'});
try {
  for (const mode of ['missing', 'null', 'none']) {
    const page = await browser.newPage({ offline: true, viewport: {width: 960, height: 540} });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()); });
    await page.addInitScript(mode => {
      Object.defineProperty(navigator, 'gpu', {value: mode === 'null' ? {requestAdapter: async () => null} : undefined});
      if (mode === 'none') {
        const context = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (name, options) {
          return name === 'webgl2' ? null : context.call(this, name, options);
        };
      }
    }, mode);
    await page.goto(pathToFileURL('纽约街角-预览.html').href + '#low');
    const canvas = page.locator('canvas[data-ready]');
    await canvas.waitFor();
    const info = await canvas.evaluate(c => ({...c.dataset}));
    if (mode !== 'none') {
      assert.equal(info.backend, 'webgl2');
      assert.equal(info.ready, 'true');
      assert.equal(info.quality, 'low');
      const image = PNG.sync.read(await canvas.screenshot());
      assert.ok(new Set(image.data).size > 180);
    } else {
      assert.equal(info.ready, 'false');
      assert.match(await page.locator('#status').innerText(), /WebGL 2/);
    }
    assert.deepEqual(errors, []);
    console.log(mode, info.backend ?? '无法初始化，已提示');
    await page.close();
  }
} finally {
  await browser.close();
}
