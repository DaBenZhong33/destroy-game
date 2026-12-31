import {openWindows} from '../world/windows';
import {occupancy, interval} from '../engine/occupancy';
import {cutGroups} from '../destruction/connectivity';
import { PerspectiveCamera, Scene, Vector3 } from 'three/webgpu';
import { createTools } from '../rendering/tools';
import { projection } from '../rendering/changes';
import { actions } from '../ui/actions';
import { resolveTarget } from '../gameplay/target';
import { simulation } from './simulation';
import { daylight } from '../rendering/daylight';
import { orchard, sampleStreet, workshop } from '../world/scenes';
import { installSampleGuide } from '../ui/sampleGuide';
import { recentModel, installModel } from '../persistence/workshop';
import { installImporter } from '../ui/importer';
import { locomotion } from '../gameplay/locomotion';
import { createBlade } from '../rendering/blade';
import { fixedClock } from './clock';
import { bladePart } from '../world/blade';
import { WorldState } from '../world/state';
import { controls } from '../ui/controls';
import { viewport } from '../core/viewport';
import { initialize } from '../rendering/renderer';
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
      document.querySelector('dialog p')!.textContent='住宅试装';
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
  const view = projection(scene, world, facade);
  const tools = createTools(renderer, canvas);
  const sign = initial.parts.some(p=>p.id===bladePart.id) ? createBlade(scene) : undefined;
  const dir = new Vector3();
  const checking = options.has('check');
  const inspect = checking && options.has('steps');
  const look:object[] = [];
  let frameMs = 0;
  const {player} = world;
  const trace = checking ? (sample:object) => {
    if (look.length >= 512) look.splice(0,128);
    look.push({tick:world.tick,frameMs,...sample});
  } : undefined;
  const sim = await simulation(world,view,tools,checking,trace,id=>input.turned(id));
  const {walk,grip,building,buttons,track,impacts,timings} = sim;
  const {rubble} = grip;
  const input = controls(canvas,player,()=>{grip.release();world.home();},
    (reason,time)=>{resetWheel();sim.cancel(reason,time);},sim.control,trace);
  const resetWheel = actions(canvas,sim.action,input.enabled);
  const pause = document.querySelector('dialog')!;
  const clock = fixedClock();
  function rebuild() {
    input.clear('rebuild');
    sim.rebuild(floor && landingView(floor));
    view.sync();
    sun.shadow.needsUpdate = true;
  }
  rebuild();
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
    if (e.code === 'KeyR' && !e.repeat && input.enabled(e)) rebuild();
  });
  const bench = checking && sample && !inspect && options.has('bench') ? sim.bench : undefined;
  if (checking) Object.assign(window, { preview: Object.assign(world, {
    placeSign(p:typeof player,pose:typeof world.sign) {
      rebuild();
      grip.restore(pose);
      Object.assign(player,p,{grounded:true,vy:0});
      view.sync();
    },
    impacts, look, viewAngles:input.view, bench,
    ...(inspect && {
      walk,track,grounding:rubble.roots,
      voxelCheck:{
        occupancy,interval,sources:(p:Parameters<typeof openWindows>[0])=>p.profile??openWindows(p),
        strike(from:number[],aim:number[],single=true) {
          const origin=new Vector3().fromArray(from);
          const ok=building.strike(origin,new Vector3().fromArray(aim).sub(origin).normalize(),false,single);
          building.step();
          walk.rubble(world.debris);
          view.sync();
          return ok;
        },
        // 确定性分裂输入：直接给定断面，后续仍走正式刚体、命中与重建路径。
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
        rebuild();
        walk.rubble(world.debris);
        view.sync();
        return {id,hit:true,rebuilt:true};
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
    rebuild, stats: () => ({...sim.stats(),meshMs:world.meshMs,voxels:view.effects.blocks.count(),
      timings,activeVoxels:view.effects.blocks.active()}),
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
  let last = performance.now();
  function frame(now: number, steps?:number,axes?:[number,number][],endTime?:number) {
    const elapsed = (now - last) / 1000;
    frameMs = elapsed * 1000;
    last = now;
    let redraw = false;
    if (checking) timings.physics=timings.damage=timings.effects=0;
    function simulate(dt:number,time:number,axis?:[number,number]) {
      const result=sim.simulate(dt,time,axis,inspect);
      if (result.shadow) sun.shadow.needsUpdate = true;
      redraw ||= result.redraw;
    }
    if (steps!==undefined) {
      // 手动单步默认从已派发输入开始；定时回放显式给出本批最后一步的时刻。
      const first = endTime === undefined ? performance.now() : endTime - (steps-1)*1000/60;
      for (let i=0;i<steps;i++) simulate(1/60, first+i*1000/60, axes?.[i]);
    } else if (!pause.open) clock(elapsed,(dt,lag)=>simulate(dt,now-lag*1000));
    if (redraw) {
      view.sync();
      sun.shadow.needsUpdate = true;
    }
    sign?.sync(world.sign,world.sign.detached || (!world.missing.has(bladePart.id) && !world.remnants.has(bladePart.id)));
    camera.position.set(player.x, sim.eye + 1.64, player.z);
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
