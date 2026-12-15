import { PerspectiveCamera, Scene } from 'three/webgpu';
import { color, mix, positionWorld } from 'three/tsl';
import { viewport } from '../core/viewport';
import { initialize } from '../rendering/renderer';

const status = document.querySelector('output')!;
const canvas = document.querySelector('canvas')!;

async function start() {
  const options = new URLSearchParams(location.hash.slice(1));
  const renderer = await initialize(canvas, options.has('webgl'));
  const scene = new Scene();
  const camera = new PerspectiveCamera(66, 1, .04, 300);
  scene.backgroundNode = mix(color(0xf5eece), color(0x4e98cf), positionWorld.normalize().y.smoothstep(-.3, .55));

  function resize() {
    const {aspect, fov, scale} = viewport(innerWidth, innerHeight, devicePixelRatio);
    camera.aspect = aspect;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(scale);
    renderer.setSize(innerWidth, innerHeight, false);
    renderer.render(scene, camera);
  }
  window.addEventListener('resize', resize);
  resize();
  status.hidden = true;
  canvas.dataset.ready = 'true';
}

start().catch(error => {
  console.error(error);
  status.textContent = '街区加载失败。请使用支持 WebGPU 或 WebGL 2 的浏览器，并启用硬件加速。';
  canvas.dataset.ready = 'false';
});
