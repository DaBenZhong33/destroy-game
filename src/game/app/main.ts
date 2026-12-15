import { PerspectiveCamera, Scene } from 'three/webgpu';
import source from '../city/orchard.json';
import { district } from '../city/district';
import { buildFacades } from '../city/facades';
import { buildStreets } from '../city/streets';
import { buildParked } from '../assets/parked';
import { buildTrees } from '../assets/trees';
import { daylight } from '../rendering/daylight';
import { buildApartment } from '../world/apartment';
import { buildShell } from '../world/shell';
import { buildRooms } from '../rendering/rooms';
import { buildEnvelope } from '../rendering/shell';
import { locomotion } from '../gameplay/locomotion';
import { fixedClock } from './clock';
import { blueprint, WorldState } from '../world/state';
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
  const rooms = buildApartment(), shell = buildShell();
  const world = new WorldState(blueprint(city, objects, [...rooms, ...shell]));
  buildRooms(scene, rooms);
  buildEnvelope(scene, shell);
  const walk = locomotion(city, objects, world.blueprint.parts);
  const { player } = world;
  const input = controls(canvas, player, () => world.home());
  const clock = fixedClock();
  if (options.has('check')) Object.assign(window, { preview: world });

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
  let last = performance.now(), eye = player.y;
  function frame(now: number) {
    const elapsed = (now - last) / 1000;
    last = now;
    if (!document.querySelector('dialog')!.open) clock(elapsed, dt => {
      input(dt, walk);
      world.tick++;
    });
    eye = player.grounded && Math.abs(eye - player.y) < .45
      ? eye + (player.y - eye) * (1 - Math.exp(-elapsed * 20)) : player.y;
    camera.position.set(player.x, eye + 1.64, player.z);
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
