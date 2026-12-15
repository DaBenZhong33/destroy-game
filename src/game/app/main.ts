import { PerspectiveCamera, Scene } from 'three/webgpu';
import source from '../city/orchard.json';
import { district } from '../city/district';
import { buildFacades } from '../city/facades';
import { buildStreets } from '../city/streets';
import { buildParked } from '../assets/parked';
import { buildTrees } from '../assets/trees';
import { daylight } from '../rendering/daylight';
import { spawn, walkSpace } from '../gameplay/walk';
import { controls } from '../ui/controls';
import { viewport } from '../core/viewport';
import { initialize } from '../rendering/renderer';

const status = document.querySelector('output')!;
const canvas = document.querySelector('canvas')!;

async function start() {
  const options = new URLSearchParams(location.hash.slice(1));
  const renderer = await initialize(canvas, options.has('webgl'));
  const scene = new Scene();
  const camera = new PerspectiveCamera(66, 1, .04, 300);
  daylight(scene, renderer);
  const city = district(source);
  buildFacades(scene, city.buildings);
  const objects = [...buildStreets(scene, city), ...buildParked(scene), ...buildTrees(scene)];
  const walk = walkSpace(city, objects);
  const player = spawn();
  const input = controls(canvas, player, () => Object.assign(player, spawn()));
  if (options.has('check')) Object.assign(window, { preview: { player, objects } });

  function resize() {
    const {aspect, fov, scale} = viewport(innerWidth, innerHeight, devicePixelRatio);
    camera.aspect = aspect;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(scale);
    renderer.setSize(innerWidth, innerHeight, false);
  }
  window.addEventListener('resize', resize);
  resize();
  let last = performance.now();
  function frame(now: number) {
    let elapsed = Math.min(.1, (now - last) / 1000);
    last = now;
    while (elapsed > 0) {
      const dt = Math.min(1 / 60, elapsed);
      input(dt, walk);
      elapsed -= dt;
    }
    camera.position.set(player.x, player.y + 1.64, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  frame(last);
  status.hidden = true;
  canvas.dataset.ready = 'true';
}

start().catch(error => {
  console.error(error);
  status.textContent = '街区加载失败。请使用支持 WebGPU 或 WebGL 2 的浏览器，并启用硬件加速。';
  canvas.dataset.ready = 'false';
});
