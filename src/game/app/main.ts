import {occupancy, interval} from '../engine/occupancy';
import {sources, ownership, validOwnership} from '../persistence/ownership';
import {cutGroups} from '../destruction/connectivity';
import { PerspectiveCamera, Scene, Vector3 } from 'three/webgpu';
import { createTools } from '../rendering/tools';
import { projection } from '../rendering/changes';
import { actions } from '../ui/actions';
import { bladeLocal, resolveTarget } from '../gameplay/target';
import { collapse } from '../destruction/collapse';
import { daylight } from '../rendering/daylight';
import { orchard, sampleStreet, workshop } from '../world/scenes';
import { installSampleGuide } from '../ui/sampleGuide';
import { recentModel, installModel } from '../persistence/workshop';
import { installImporter } from '../ui/importer';
import { locomotion } from '../gameplay/locomotion';
import { setupGrip } from '../gameplay/grab';
import { fixedClock } from './clock';
import { strokes } from '../gameplay/stroke';
import { WorldState } from '../world/state';
import { controls } from '../ui/controls';
import { viewport } from '../core/viewport';
import { initialize } from '../rendering/renderer';
import { installSaves, type SaveSnapshot } from '../persistence/saves';
import {walkupSite,landingView} from '../interior/walkup';
import {createMaterialState, fractureByMaterial, materialAudit, materialImpact} from '../destruction/materialRules';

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
  const recent = await recentModel().catch(()=>undefined);
  const model = options.has('model') ? recent : undefined;
  const {aspect,fov} = viewport(innerWidth,innerHeight,devicePixelRatio);
  const trial=options.has('walkup') && !options.has('custom');
  const sample = !model && options.has('sample') ? sampleStreet(scene,options.has('custom'),trial) : undefined;
  const trialFloors=trial && sample ? sample.interior.floors : [];
  const site=trialFloors.find(p=>p.building===options.get('building'))?.building??walkupSite;
  const levels=trialFloors.filter(p=>p.building===site);
  const requested=Math.trunc(Number(options.get('walkup')))||2;
  const floor=levels.find(p=>p.level===Math.max(1,Math.min(levels.length,requested)));
  const {initial,facade} = model ? workshop(scene,model.asset,aspect,fov) : sample ?? orchard(scene);
  const layout = initial.city.layout ?? 'orchard-1';
  canvas.dataset.layout = model ? 'workshop' : layout;
  if (sample) {
    document.title = '纽约街角 · 20 栋实楼';
    canvas.setAttribute('aria-label',document.title);
    document.querySelector('#area')!.textContent = '下东区 · 20 栋实楼';
    document.querySelector('dialog p')!.textContent = 'Orchard St × Rivington St · 历史影像样本';
    if (floor) {
      const number=site.slice(1,-3);
      document.title='纽约街角 · '+number+' 试装';
      canvas.setAttribute('aria-label',document.title);
      document.querySelector('#area')!.textContent=number+' · '+(floor.level===1?'首层商铺':'一梯两户');
      document.querySelector('dialog p')!.textContent='住宅试装 · 独立存档';
    }
    Object.assign(sun.shadow.camera,{left:-58,right:58,top:58,bottom:-58,far:158});
    sun.shadow.camera.updateProjectionMatrix();
  }
  if (model) {
    document.title = '模型工坊 · '+model.asset.name;
    canvas.setAttribute('aria-label',document.title);
    document.querySelector('#area')!.textContent = '模型工坊';
    document.querySelector('dialog p')!.textContent = model.asset.name;
    document.querySelector('#home')!.lastChild!.textContent = '返回起点';
    sun.position.set(9,16,10);
    Object.assign(sun.shadow.camera,{left:-10,right:10,top:10,bottom:-10,far:42});
    sun.shadow.camera.updateProjectionMatrix();
  }
  const world = new WorldState(initial);
  const walk = locomotion(initial.city, initial.objects, initial.parts, world.missing,initial.yard?.limit,world.surfaceIndex);
  const view = projection(scene, world, facade);
  const grip = await setupGrip(scene, world, view.effects.impact,view.effects.blocks.emit);
  const building = collapse(world,view,grip);
  const {rubble} = grip;
  const stable = () => world.sign.sleeping && rubble.stable() && player.grounded && walk.safe(player);
  const tools = createTools(renderer, canvas);
  const dir = new Vector3();
  const stroke = strokes(tools.start, (area,single) => {
    const hit = resolveTarget(world,rubble,camera.position,dir,area?1:0);
    if (options.has('check')) Object.assign(world,{lastSwing:{tick:world.tick,yaw:player.yaw,pitch:player.pitch},lastStrike:hit ? {
      tick:world.tick,kind:hit.kind,id:hit.part.id,point:hit.point,distance:hit.distance,allowed:hit.allowed,
      local:hit.kind==='blade' ? bladeLocal(world,hit.point).point :
        hit.kind==='debris' ? hit.point.clone().applyMatrix4(hit.piece.inverse) : hit.point,
    } : null});
    tools.swing(!!hit && building.strike(camera.position,dir,area,single,hit));
  });
  const checking = options.has('check');
  const look:object[] = [];
  let frameMs = 0;
  const { player } = world;
  const input = controls(canvas, player, () => { grip.release(); world.home(); },
    () => { action.cancel(); walk.cancel(); }, checking ? sample => {
      if (look.length >= 512) look.splice(0,128);
      look.push({tick:world.tick,frameMs,...sample});
    } : undefined);
  const action = actions(canvas,()=>{ stroke.reset(); tools.reset(); grip.release(); },input.enabled);
  const buttons = action.state;
  const pause = document.querySelector('dialog')!;
  const clock = fixedClock();
  const impacts: (ReturnType<typeof grip.step>['collisions'][number] & {tick:number})[] = [];
  const track:number[][]=[];
  function apply(snapshot: SaveSnapshot | null) {
    input.clear(snapshot ? 'restore' : 'rebuild');
    impacts.length = 0;
    track.length = 0;
    action.select(0);
    building.restore(snapshot);
    walk.rubble(world.debris);
    if (!snapshot && floor) Object.assign(player,landingView(floor));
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
    model:model?.id,layout,
    stable,
    validPart: id => view.parts.has(id),
    validBoxes: save=>validOwnership(view.parts,save),
    release: action.cancel,
    capture: () => {
      const {x, y, z, yaw, pitch} = player;
      return {version: 3, scene: model ? 'workshop' : layout, model:model?.id, player: {x, y, z, yaw, pitch},
        cuts: [...world.cuts].flatMap(([id,list])=>list.map(c=>({id,...c}))),
        stress:[...world.supports.stress],failed:[...world.supports.failed],rubble:rubble.save(),
        materialStates:[...world.materialStates].map(([id,state])=>({id,state})),
        retained:[...world.supports.retained].map(([id,boxes])=>({id,
          boxes:boxes.map(({x,y,z,width,height,depth})=>({x,y,z,width,height,depth}))})),
        damage: [...world.marks.values()], sign: {...world.sign}};
    },
    apply,
  });
  function switchScene(next:'model'|'street'|'sample') {
    options.delete('model');
    options.delete('sample');
    options.delete('custom');
    options.delete('walkup');
    options.delete('building');
    if (next!=='street') options.set(next,'');
    location.hash = options.toString();
    location.reload();
  }
  installImporter(model?.asset.name,async asset=>{
    if (asset) await installModel(asset);
    switchScene(asset?'model':'street');
  },recent && {name:recent.asset.name,resume:()=>switchScene('model')});
  installSampleGuide(sample?.plans,()=>switchScene(sample?'street':'sample'),runs=>{
    const [a,b]=runs[0].start, [c,d]=runs[runs.length-1].end;
    const mx=(a+c)/2, mz=(b+d)/2, len=Math.hypot(c-a,d-b);
    const nx=(b-d)/len, nz=(c-a)/len;
    // 站在对街车道，避开固定街具、停放车辆及已落地的残骸。
    for (const offset of [0,-1.4,1.4,-2.8,2.8]) for (const distance of [10.8,9.3,8.1,7]) {
      const x=mx+distance*nx+offset*nz, z=mz+distance*nz-offset*nx;
      const y=world.ground(x,z);
      if (!walk.safe({x,y,z})) continue;
      grip.release();
      Object.assign(player,{x,y,z,yaw:Math.atan2(x-mx,z-mz),pitch:.418,vy:0,grounded:true});
      return true;
    }
    return false;
  });
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyR' && !e.repeat && input.enabled(e)) void saves.rebuild();
  });
  const inspect = checking && options.has('steps');
  const timings = {physics:0,damage:0,effects:0,render:0};
  // 压测只安排共振器单击和观测，不接管帧时钟或补步。
  const bench = checking && sample && !inspect && options.has('bench') ? {
    counts: grip.counts, roots: rubble.roots,
    fire: undefined as undefined | (()=>boolean),
    record: undefined as undefined | ((measurement:Record<string,number>)=>void),
  } : undefined;
  if (checking) Object.assign(window, { preview: Object.assign(world, {
    impacts, look, viewAngles:input.view, bench,
    ...(inspect && {
      walk,track,grounding:rubble.roots,
      voxelCheck:{
        occupancy,interval,sources,claim:()=>ownership(view.parts),apply,
        capture:saves.capture,valid:saves.valid,
        strike(from:number[],aim:number[],single=true) {
          const origin=new Vector3().fromArray(from);
          const ok=building.strike(origin,new Vector3().fromArray(aim).sub(origin).normalize(),false,single);
          building.step();
          walk.rubble(world.debris);
          view.sync();
          return ok;
        },
        // 确定性分裂输入：直接给定断面，后续仍走正式刚体、命中与读档路径。
        split(id:string,axis:'x'|'y'|'z',plane:number) {
          const part=view.parts.get(id)!;
          const boxes=world.remnants.get(id)??[part];
          const groups=cutGroups(boxes,axis,plane);
          grip.remove(id);
          world.missing.add(id);
          world.supports.retained.set(id,[]);
          world.remnants.set(id,[]);
          world.refreshSurfaces([id]);
          for (const group of groups) rubble.spawn(group,0,new Vector3(),new Vector3());
          walk.rubble(world.debris);
          view.sync();
          return groups.length;
        },
      },
      staticWalk:locomotion(initial.city,initial.objects,initial.parts,world.missing,initial.yard?.limit,world.surfaceIndex),
      materialAudit: () => materialAudit(initial.parts),
      materialProbe: (id:string, speed:number) => {
        const part = view.parts.get(id);
        if (!part) return;
        const state = createMaterialState([part]);
        const point = {x:part.x,y:part.y,z:part.z};
        materialImpact(state,speed,point,[part]);
        return {id,material:part.material,response:state.response,groups:fractureByMaterial([part],speed,point).length,state};
      },
      materialStrike: (id:string) => {
        const part=view.parts.get(id);
        if (!part) return;
        const dimensions={x:'width',y:'height',z:'depth'} as const;
        let axis:'x'|'y'|'z'='x';
        for (const candidate of ['y','z'] as const) if (part[dimensions[candidate]]>part[dimensions[axis]]) axis=candidate;
        const size=dimensions[axis];
        const from={x:part.x,y:part.y,z:part.z};
        from[axis]=part[axis]+part[size]/2+.04;
        const aim={x:part.x,y:part.y,z:part.z};
        const hit=resolveTarget(world,rubble,new Vector3(from.x,from.y,from.z),
          new Vector3(aim.x-from.x,aim.y-from.y,aim.z-from.z),0);
        if (!hit || hit.part.id!==id) return {id,hit:false};
        building.strike(new Vector3(from.x,from.y,from.z),new Vector3(aim.x-from.x,aim.y-from.y,aim.z-from.z).normalize(),false,true,hit);
        building.step();
        walk.rubble(world.debris);
        view.sync();
        const snapshot=saves.capture();
        const valid=saves.valid(snapshot);
        building.restore(snapshot);
        walk.rubble(world.debris);
        view.sync();
        return {id,hit:true,valid};
      },
      aim(from:number[],aim:number[],tool:number) {
        const origin=new Vector3().fromArray(from);
        const hit=resolveTarget(world,rubble,origin,new Vector3().fromArray(aim).sub(origin),tool);
        return hit && {kind:hit.kind,id:hit.part.id,point:hit.point,distance:hit.distance,allowed:hit.allowed,
          serial:hit.kind==='debris'?hit.piece.serial:undefined};
      },
      // 截帧时停在确定的物理步。仍由原输入、落锤、固定步和投影链执行。
      advance(steps:number,axes?:[number,number][],endTime?:number) {
        frame(last+steps*1000/60,steps,axes,endTime);
      },
    }),
    target(tool = buttons.tool) {
      const hit = resolveTarget(world,rubble,camera.position,dir,tool);
      return hit ? {kind:hit.kind,id:hit.part.id,point:hit.point,distance:hit.distance,allowed:hit.allowed} : null;
    },
    strikeOffset() {
      const hit = (world as {lastStrike?: {point:Vector3}}).lastStrike;
      if (!hit) return;
      const point = hit.point.clone().project(camera);
      return Math.hypot(point.x*innerWidth,point.y*innerHeight)/2;
    },
    rebuild: saves.rebuild, stats: () => ({bodies: Number(world.sign.detached)+world.debris.size,
      meshMs: world.meshMs, ...rubble.stats, secondary:building.secondary, voxels:view.effects.blocks.count(), stable:stable(), held:rubble.held,
      timings, activeVoxels:view.effects.blocks.active(),
      active:Number(!world.sign.sleeping)+[...world.debris].filter(d=>!d.body.isFixed() && !d.body.isSleeping()).length}),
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
  function frame(now: number, steps?:number,axes?:[number,number][],endTime?:number) {
    const elapsed = (now - last) / 1000;
    frameMs = elapsed * 1000;
    last = now;
    if (pause.open) action.cancel();
    let redraw = false;
    if (checking) timings.physics=timings.damage=timings.effects=0;
    function simulate(dt:number,time:number,axis?:[number,number]) {
      if (inspect && !track.length) track.push([player.x,player.y,player.z]);
      if (!pause.open && axis) walk(player,axis[0],axis[1],6*dt,false,dt);
      else if (!pause.open) input.step(dt, walk.control, time);
      else walk.control(player, 0, 0, 0, false, dt);
      if (!pause.open) action.step(time);
      if (!pause.open && bench?.fire?.()) {
        buttons.tool = 1;
        buttons.pressed = true;
        eye = player.y;
      }
      // 在命中前更新视点；补步也逐步平滑，最终绘制复用末步眼高。
      eye = player.grounded && Math.abs(eye - player.y) < .45
        ? eye + (player.y - eye) * (1 - Math.exp(-dt * 20)) : player.y;
      camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
      camera.position.set(player.x, eye + 1.64, player.z);
      camera.getWorldDirection(dir);
      const before = world.sign;
      const meter = bench?.record ? {starts:0, solveMs:0} : undefined;
      const previous = impacts.length;
      let start = checking ? performance.now() : 0;
      const {hits:contacts,moving,collisions} = grip.step(camera.position, dir, buttons.tool === 2 && buttons.pressed, buttons.tool === 2 && buttons.active, meter);
      if (before !== world.sign) sun.shadow.needsUpdate = true;
      const physicsMs = checking ? performance.now()-start : 0;
      if (checking) {
        timings.physics+=physicsMs;
        start=performance.now();
      }
      for (const {id,speed,point} of contacts) building.apply({id,amount:speed*.65,point});
      for (const hit of collisions) if (building.crush(hit) && checking) {
        impacts.push({...hit,tick:world.tick});
      }
      // 先提交当步碰撞造成的断口，再从最新的实心盒判定本步落锤。
      const impacted = building.step();
      if (!pause.open) stroke.update(world.tick,buttons);
      const changed = building.step() || impacted;
      if (changed || moving) {
        walk.rubble(world.debris);
        if (!model && !sample) world.change('building:120');
        redraw = true;
      }
      buttons.pressed = false;
      if (checking) {
        timings.damage+=performance.now()-start;
        start=performance.now();
      }
      view.effects.tick(dt);
      if (checking) timings.effects+=performance.now()-start;
      if (meter) bench?.record?.({...meter, ...grip.counts(), physicsMs,
        candidates:collisions.length, effective:impacts.length-previous});
      world.tick++;
      if (inspect) track.push([player.x,player.y,player.z]);
    }
    if (steps!==undefined) {
      // 手动单步默认从已派发输入开始；定时回放显式给出本批最后一步的时刻。
      const first = endTime === undefined ? performance.now() : endTime - (steps-1)*1000/60;
      for (let i=0;i<steps;i++) simulate(1/60, first+i*1000/60, axes?.[i]);
    } else if (!pause.open || !stable()) clock(elapsed,(dt,lag)=>simulate(dt,now-lag*1000));
    if (redraw) {
      view.sync();
      sun.shadow.needsUpdate = true;
    }
    saves.checkWaiting();
    if (pause.open && stable()) eye = player.y;
    camera.position.set(player.x, eye + 1.64, player.z);
    const angles = input.view();
    camera.rotation.set(angles.pitch, angles.yaw, 0, 'YXZ');
    camera.getWorldDirection(dir);
    const renderStart = checking ? performance.now() : 0;
    renderer.render(scene, camera);
    if (checking) timings.render=performance.now()-renderStart;
    const target = resolveTarget(world,rubble,camera.position,dir,buttons.tool);
    tools.draw(buttons.tool, buttons.active, !!target?.allowed, world.sign.held || rubble.held, view.effects.shake(),target);
    if (!inspect) requestAnimationFrame(frame);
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
