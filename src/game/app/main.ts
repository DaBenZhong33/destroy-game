import { PerspectiveCamera, Scene, Vector3 } from 'three/webgpu';
import { createTools } from '../rendering/tools';
import { projection } from '../rendering/changes';
import { actions } from '../ui/actions';
import { cast, type Mark } from '../destruction/damage';
import { partition } from '../destruction/structure';
import { collapse } from '../destruction/collapse';
import source from '../city/orchard.json';
import { district } from '../city/district';
import { buildFacades } from '../city/facades';
import { buildStreets } from '../city/streets';
import { buildParked } from '../assets/parked';
import { buildTrees } from '../assets/trees';
import { daylight } from '../rendering/daylight';
import { buildApartment } from '../world/apartment';
import { buildShell } from '../world/shell';
import { installWindows } from '../world/windows';
import { buildRooms } from '../rendering/rooms';
import { buildEnvelope } from '../rendering/shell';
import { locomotion } from '../gameplay/locomotion';
import { setupGrip } from '../gameplay/grab';
import { fixedClock } from './clock';
import { strokes } from '../gameplay/stroke';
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
  const facade = buildFacades(scene, city.buildings);
  const objects = [...buildStreets(scene, city), ...buildParked(scene), ...buildTrees(scene)];
  const rooms = buildApartment(), shell = buildShell();
  const exterior = installWindows(partition(shell));
  const world = new WorldState(blueprint(city, objects, [...partition(rooms),...exterior,...facade.fixtures,
    {id:'120/tower',kind:'fixture',material:'metal',x:-11.05,y:10.33,z:11.2,
      width:2.76,height:5.16,depth:2.76,color:0x956646}]));
  buildRooms(scene, rooms);
  buildEnvelope(scene, exterior);
  const { parts } = world.blueprint;
  const walk = locomotion(city, objects, parts, world.missing);
  const view = projection(scene, world, facade);
  const grip = await setupGrip(scene, world, view.effects.impact);
  const building = collapse(world,view,grip);
  const {rubble} = grip;
  const stable = () => world.sign.sleeping && rubble.stable() && player.grounded && walk.safe(player);
  const tools = createTools(renderer, canvas);
  const dir = new Vector3();
  const stroke = strokes(tools.start, area => tools.swing(building.strike(camera.position,dir,area)));
  const action = actions(canvas,()=>{ stroke.reset(); tools.reset(); });
  const buttons = action.state;
  const pause = document.querySelector('dialog')!;
  pause.addEventListener('toggle',action.cancel);
  const { player } = world;
  const input = controls(canvas, player, () => { grip.release(); world.home(); });
  const clock = fixedClock();
  function apply(snapshot: SaveSnapshot | null) {
    action.select(0);
    building.restore(snapshot);
    walk.refresh(world.surfaces);
    walk.rubble(world.debris);
    if (snapshot) {
      if (walk.safe(snapshot.player)) {
        const {x, y, z, pitch, yaw} = snapshot.player;
        Object.assign(player, {x, y, z, pitch, yaw});
      }
    }
    view.sync();
    sun.shadow.needsUpdate = true;
  }
  apply(null);
  const saves = await installSaves({
    stable,
    validPart: id => view.parts.has(id),
    release: () => { action.cancel(); grip.release(); },
    capture: () => {
      const {x, y, z, yaw, pitch} = player;
      return {version: 2, scene: 'orchard-1', player: {x, y, z, yaw, pitch},
        cuts: [...world.cuts].flatMap(([id,list])=>list.map(c=>({id,...c}))),
        stress:[...world.supports.stress],failed:[...world.supports.failed],rubble:rubble.save(),
        retained:[...world.supports.retained].map(([id,boxes])=>({id,
          boxes:boxes.map(({x,y,z,width,height,depth})=>({x,y,z,width,height,depth}))})),
        damage: [...world.marks.values()], sign: {...world.sign}};
    },
    apply,
  });
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyR' && !e.repeat && !pause.open) void saves.rebuild();
  });
  if (options.has('check')) Object.assign(window, { preview: Object.assign(world, {
    rebuild: saves.rebuild, stats: () => ({bodies: Number(world.sign.detached)+world.debris.size,
      meshMs: world.meshMs, ...rubble.stats, secondary:building.secondary, voxels:view.effects.blocks.count(), stable:stable(), held:rubble.held,
      active:[...world.debris].filter(d=>!d.body.isFixed() && !d.body.isSleeping()).length}),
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
    let redraw = false;
    if (!pause.open || !stable()) clock(elapsed, dt => {
      if (!pause.open) input(dt, walk);
      else walk(player, 0, 0, 0, false, dt);
      camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
      camera.position.set(player.x, eye + 1.64, player.z);
      camera.getWorldDirection(dir);
      const before = world.sign;
      const {hits:contacts,moving,collisions} = grip.step(camera.position, dir, buttons.tool === 2 && buttons.pressed, buttons.tool === 2 && buttons.active);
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
      for (const event of events) building.apply(event);
      if (!pause.open) stroke.update(world.tick,buttons);
      for (const collision of collisions) building.crush(collision);
      const changed = building.step();
      if (changed) walk.refresh(world.surfaces);
      if (changed || moving) {
        walk.rubble(world.debris);
        saves.changed();
        world.change('building:120');
        redraw = true;
      }
      buttons.pressed = false;
      view.effects.tick(dt);
      world.tick++;
    });
    if (redraw) {
      view.sync();
      sun.shadow.needsUpdate = true;
    }
    saves.update();
    eye = player.grounded && Math.abs(eye - player.y) < .45
      ? eye + (player.y - eye) * (1 - Math.exp(-elapsed * 20)) : player.y;
    camera.position.set(player.x, eye + 1.64, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
    camera.getWorldDirection(dir);
    camera.rotation.x += view.effects.shake();
    renderer.render(scene, camera);
    const reach = buttons.tool === 0 ? 3 : 8;
    const target = buttons.tool === 2 ? grip.canGrab(camera.position,dir)
      : !!cast(world.surfaces,world.missing,camera.position,dir,reach) || !!rubble.hit(camera.position,dir,reach);
    tools.draw(buttons.tool, buttons.active, target, world.sign.held || rubble.held);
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
