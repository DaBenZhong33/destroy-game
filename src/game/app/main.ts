import { PerspectiveCamera, Scene, Vector3 } from 'three/webgpu';
import { createTools } from '../rendering/tools';
import { projection } from '../rendering/changes';
import { actions } from '../ui/actions';
import { cast, strike, damage, type Mark } from '../destruction/damage';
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
import { setupGrip } from '../gameplay/grab';
import { fixedClock } from './clock';
import { blueprint, WorldState } from '../world/state';
import { controls } from '../ui/controls';
import { viewport } from '../core/viewport';
import { initialize } from '../rendering/renderer';
import { installSaves, type SaveSnapshot } from '../persistence/saves';

const status = document.querySelector('output')!;
const canvas = document.querySelector('canvas')!;

async function start() {
  const options = new URLSearchParams(location.hash.slice(1));
  const low = options.has('low');
  canvas.dataset.quality = low ? 'low' : 'normal';
  const renderer = await initialize(canvas, options.has('webgl'), !low);
  const scene = new Scene();
  const camera = new PerspectiveCamera(66, 1, .04, 300);
  const sun = daylight(scene, renderer);
  if (low) renderer.shadowMap.enabled = false;
  const city = district(source);
  buildFacades(scene, city.buildings);
  const objects = [...buildStreets(scene, city), ...buildParked(scene), ...buildTrees(scene)];
  const rooms = buildApartment(), shell = buildShell();
  const world = new WorldState(blueprint(city, objects, [...rooms, ...shell]));
  buildRooms(scene, rooms);
  buildEnvelope(scene, shell);
  const { parts } = world.blueprint;
  const walk = locomotion(city, objects, parts, world.missing);
  const grip = await setupGrip(scene, world);
  const view = projection(scene, world);
  const tools = createTools(renderer, canvas);
  const action = actions(canvas);
  const buttons = action.state;
  const dir = new Vector3();
  const pause = document.querySelector('dialog')!;
  let lastStrike = -Infinity;
  const { player } = world;
  const input = controls(canvas, player, () => { grip.release(); world.home(); });
  const clock = fixedClock();
  function apply(snapshot: SaveSnapshot | null) {
    action.select(0);
    lastStrike = -Infinity;
    const previous = [...world.marks.keys()];
    world.reset();
    if (snapshot) {
      damage(parts, world.marks, world.missing, snapshot.damage);
      if (walk.safe(snapshot.player)) {
        const {x, y, z, pitch, yaw} = snapshot.player;
        Object.assign(player, {x, y, z, pitch, yaw});
      }
    }
    grip.restore(snapshot?.sign);
    view.effects.reset();
    view.sync(new Set([...previous, ...world.marks.keys()]), false);
  }
  const saves = await installSaves({
    stable: () => world.sign.sleeping && player.grounded && walk.safe(player),
    validPart: id => view.parts.has(id),
    release: () => { action.cancel(); grip.release(); },
    capture: () => {
      const {x, y, z, yaw, pitch} = player;
      return {version: 1, scene: 'orchard-1', player: {x, y, z, yaw, pitch},
        damage: [...world.marks.values()], sign: {...world.sign}};
    },
    apply,
  });
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyR' && !e.repeat && !pause.open) void saves.rebuild();
  });
  if (options.has('check')) Object.assign(window, { preview: Object.assign(world, {
    rebuild: saves.rebuild, stats: () => ({bodies: Number(world.sign.detached), meshMs: world.meshMs}),
  }) });

  function resize() {
    const {aspect, fov, scale} = viewport(innerWidth, innerHeight, devicePixelRatio);
    camera.aspect = aspect;
    camera.fov = fov;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(low ? Math.min(1, scale) : scale);
    renderer.setSize(innerWidth, innerHeight, false);
  }
  window.addEventListener('resize', resize);
  resize();
  let last = performance.now(), eye = player.y;
  function frame(now: number) {
    const elapsed = (now - last) / 1000;
    last = now;
    if (pause.open) action.cancel();
    if (!pause.open || !world.sign.sleeping || !player.grounded || !walk.safe(player)) clock(elapsed, dt => {
      if (!pause.open) input(dt, walk);
      else walk(player, 0, 0, 0, false, dt);
      camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
      camera.position.set(player.x, eye + 1.64, player.z);
      camera.getWorldDirection(dir);
      const before = world.sign;
      const contacts = grip.step(camera.position, dir, buttons.tool === 2 && buttons.pressed, buttons.tool === 2 && buttons.active);
      if (before !== world.sign) {
        sun.shadow.needsUpdate = true;
        saves.changed();
      }
      const events: Mark[] = contacts.map(({id, speed}) => {
        const p = view.parts.get(id)!;
        const clamp = (a: number, center: number, size: number) => Math.max(center - size / 2, Math.min(center + size / 2, a));
        return {id, amount: speed * .65, point: [clamp(world.sign.x, p.x, p.width),
          clamp(world.sign.y, p.y, p.height), clamp(world.sign.z, p.z, p.depth)]};
      });
      if (buttons.tool !== 2 && (buttons.pressed ||
          (buttons.tool === 1 && buttons.active && world.tick - lastStrike >= 10))) {
        lastStrike = world.tick;
        tools.swing();
        events.push(...strike(parts, world.missing, camera.position, dir, buttons.tool === 1));
      }
      if (events.length) {
        const changed = damage(parts, world.marks, world.missing, events);
        if (changed.length) {
          saves.changed();
          world.change('building:120');
          for (const id of changed) if (world.missing.has(id)) grip.remove(id);
          view.sync(changed);
        }
      }
      buttons.pressed = false;
      view.effects.tick(dt);
      world.tick++;
    });
    saves.update();
    eye = player.grounded && Math.abs(eye - player.y) < .45
      ? eye + (player.y - eye) * (1 - Math.exp(-elapsed * 20)) : player.y;
    camera.position.set(player.x, eye + 1.64, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
    renderer.render(scene, camera);
    const hit = cast(parts, world.missing, camera.position, camera.getWorldDirection(dir), buttons.tool === 0 ? 3 : 8);
    const target = buttons.tool === 2 ? grip.canGrab(camera.position, dir) : !!hit;
    tools.draw(buttons.tool, buttons.active, target, world.sign.held);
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
