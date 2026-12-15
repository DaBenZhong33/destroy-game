import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

// 新工程的类型配置不可改变旧版 esbuild 的编译语义。
const legacy = await build({entryPoints: ['src/main.js'], bundle: true, platform: 'browser', target: 'es2021',
  minify: true, write: false, legalComments: 'inline', charset: 'utf8'});
assert.ok((await readFile('纽约街角.html', 'utf8')).includes(legacy.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')),
  '原型构建结果已改变');

await mkdir('checks', {recursive: true});
const dir = await mkdtemp('checks/preview-');
const url = pathToFileURL('纽约街角-预览.html');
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
      assert.ok(new Set(image.data).size > 50, '画布为空或色彩异常');
      assert.deepEqual(errors, []);
    } finally {
      if (errors.length) console.error(errors);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
