import {strict as assert} from 'node:assert';
import {mkdir, mkdtemp} from 'node:fs/promises';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';

const {outputFiles} = await build({
  stdin: {resolveDir: process.cwd(), contents: `
    import * as T from 'three';
    import {makeWorld} from './src/world.js';
    import {buildBlock} from './src/block.js';
    import {buildApartment} from './src/building.js';
    import {scenery, daylight} from './src/street.js';
    window.probe = {T, makeWorld, buildBlock, buildApartment, scenery, daylight};
  `},
  alias: {three: 'three/webgpu'}, bundle: true, minify: true, write: false,
});

async function setup(forceWebGL) {
  if (!isSecureContext) throw new Error('需要安全上下文');
  const {T, makeWorld, buildBlock, buildApartment, scenery, daylight} = window.probe;
  const renderer = new T.WebGPURenderer({forceWebGL, antialias: true, powerPreference: 'high-performance'});
  await renderer.init();
  const backend = renderer.backend;
  const info = backend.device?.adapterInfo;
  const gl = backend.gl, ext = gl?.getExtension('WEBGL_debug_renderer_info');
  const adapter = info ? {vendor: info.vendor, architecture: info.architecture,
    description: info.description, isFallbackAdapter: info.isFallbackAdapter}
    : ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '未知适配器';
  document.body.append(renderer.domElement);
  renderer.setSize(innerWidth, innerHeight);
  const scene = new T.Scene(), aspect = innerWidth / innerHeight;
  const camera = new T.PerspectiveCamera(66 + Math.max(0, 1.12 - aspect) * 29, aspect, .04, 315);
  const {sun, sky} = daylight(scene);
  // 本探针只验证几何与索引更新，排除旧版 GLSL 天空和阴影。
  scene.remove(sky);
  scene.background = new T.Color(0x9ed1fb);
  sun.castShadow = false;
  const world = makeWorld(scene);
  buildBlock(world); buildApartment(world); scenery(world); world.finish();
  const wall = world.groups.get('orchard-plaster--0.5-2-0');
  if (wall?.kind !== 'stone') throw new Error('未找到门厅隔墙');
  window.drawProbe = stage => {
    if (stage === 'street') {
      camera.position.set(8, 1.52, 13);
      camera.rotation.set(.165, .49, 0, 'YXZ');
    } else {
      camera.position.set(1.35, 1.65, -3.75);
      camera.rotation.set(0, Math.PI / 2, 0, 'YXZ');
      world.show(wall, stage !== 'open');
    }
    const hit = world.hit(new T.Ray(camera.position, camera.getWorldDirection(new T.Vector3())), 30);
    renderer.render(scene, camera);
    return {wall: hit?.part.group === wall, distance: hit?.distance ?? null};
  };
  return {revision: T.REVISION, webgpu: !!backend.isWebGPUBackend, webgl: !!backend.isWebGLBackend, adapter};
}

function changed(a, b) {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i+1] - b[i+1]) + Math.abs(a[i+2] - b[i+2]) > 24) n++;
  }
  return n;
}

await mkdir('checks', {recursive: true});
const dir = await mkdtemp('checks/probe-webgpu-');
const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || 'chrome'});
try {
  console.log('浏览器', browser.version(), '截图', dir);
  for (const force of [false, true]) for (const [width, height] of [[1280, 720], [390, 844]]) {
    const page = await browser.newPage({viewport: {width, height}});
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    try {
      // 拦截本地测试页面，提供 HTTPS 上下文，不启动服务器或访问网络。
      const url = 'https://probe.invalid/';
      await page.route(url, route => route.fulfill({contentType: 'text/html',
        body: '<!doctype html><style>body{margin:0}canvas{display:block}</style><body>'}));
      await page.goto(url);
      await page.addScriptTag({content: outputFiles[0].text});
      const info = await page.evaluate(setup, force);
      console.log(force ? '强制 WebGL 2' : '请求 WebGPU', width, height, info);
      assert.ok(force ? info.webgl : info.webgpu, '渲染后端不符合预期，请检查回退情况');
      if (!force) assert.equal(info.adapter.isFallbackAdapter, false, '无法确认 WebGPU 使用非回退适配器');
      const frames = {}, hits = {};
      for (const stage of ['street', 'wall', 'open', 'restored']) {
        hits[stage] = await page.evaluate(s => window.drawProbe(s), stage);
        const path = `${dir}/${force ? 'webgl' : 'webgpu'}-${width}-${stage}.png`;
        const image = PNG.sync.read(await page.locator('canvas').screenshot({path}));
        assert.equal(image.width * image.height, width * height);
        frames[stage] = image.data;
      }
      const removed = changed(frames.wall, frames.open), restored = changed(frames.wall, frames.restored);
      console.log({hits, removed, restored});
      assert.deepEqual(errors, []);
      assert.ok(new Set(frames.street).size > 90, '街景画布为空');
      assert.ok(hits.wall.wall && !hits.open.wall && hits.open.distance > hits.wall.distance);
      assert.deepEqual(hits.restored, hits.wall);
      assert.ok(removed > width * height * .01, '墙体画面未正确移除');
      assert.ok(frames.wall.equals(frames.restored), '墙体复原后像素不一致');
    } catch (err) {
      console.error(err, errors);
      process.exitCode = 1;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
