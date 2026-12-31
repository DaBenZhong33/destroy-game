import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { motionCommands, toolCommands } from '../gameplay/commands.ts';
import { bladeLocal, resolveTarget } from '../gameplay/target.ts';
import { locomotion } from '../gameplay/locomotion.ts';
import { setupGrip } from '../gameplay/grab.ts';
import { strokes } from '../gameplay/stroke.ts';
import { collapse } from '../destruction/collapse.ts';
import { isSample } from '../city/types.ts';
import type { WorldState } from '../world/state.ts';
import type { createTools } from '../rendering/tools.ts';

export type SimulationView = Parameters<typeof collapse>[1];
export type ToolEvents = Pick<ReturnType<typeof createTools>,'start'|'swing'|'reset'>;
export type Simulation = Awaited<ReturnType<typeof simulation>>;

// 手动检查和实时线程共用完整的一步。所有命中均使用本步的眼高与相机方向。
export async function simulation(world:WorldState,view:SimulationView,tools:ToolEvents,checking:boolean,
                                 trace?:(sample:object)=>void,turned?:(id:number)=>void) {
  const {blueprint:initial,player} = world;
  const orchard = !initial.yard && !isSample(initial.city.layout);
  const walk = locomotion(initial.city, initial.objects, initial.parts, world.missing,initial.yard?.limit,world.surfaceIndex);
  const grip = await setupGrip(world,view.effects.impact,view.effects.blocks.emit);
  const building = collapse(world,view,grip);
  const {rubble} = grip;
  const stable = () => world.sign.sleeping && rubble.stable() && player.grounded && walk.safe(player);
  const camera = new PerspectiveCamera(), dir = new Vector3();
  const strike:{lastSwing?:{tick:number;yaw:number;pitch:number};lastStrike?:{
    cell?: NonNullable<ReturnType<typeof resolveTarget>>['cell'];
    tick:number;kind:string;id:string;point:Vector3;distance:number;allowed:boolean;local:Vector3;
  }|null}={};
  const stroke = strokes(tools.start, (area,single) => {
    const hit = resolveTarget(world,rubble,camera.position,dir,area?1:0);
    if (checking) {
      strike.lastSwing={tick:world.tick,yaw:player.yaw,pitch:player.pitch};
      strike.lastStrike=hit ? {
        tick:world.tick,kind:hit.kind,id:hit.part.id,point:hit.point,distance:hit.distance,allowed:hit.allowed,
        ...(hit.cell && {cell:hit.cell}),
        local:hit.kind==='blade' ? bladeLocal(world,hit.point).point :
          hit.kind==='debris' ? hit.point.clone().applyMatrix4(hit.piece.inverse) : hit.point,
      } : null;
      Object.assign(world,strike);
    }
    tools.swing(!!hit && building.strike(camera.position,dir,area,single,hit));
  });
  const input = motionCommands(player, trace, turned);
  const action = toolCommands(()=>{ stroke.reset(); tools.reset(); grip.release(); });
  const buttons = action.state;
  const impacts: (ReturnType<typeof grip.step>['collisions'][number] & {tick:number})[] = [];
  const track:number[][]=[];
  const timings = {physics:0,damage:0,effects:0,render:0};
  const bench = {
    counts: grip.counts, roots: rubble.roots,
    fire: undefined as undefined | (()=>boolean),
    record: undefined as undefined | ((measurement:Record<string,number>)=>void),
  };
  let eye = player.y;
  function cancel(reason:string,time:number,selected?:number) {
    input.clear(reason,time);
    action.cancel();
    if (selected!==undefined) buttons.tool=selected;
    walk.cancel();
  }
  function rebuild(landing?:Partial<typeof player>) {
    if (checking) {
      strike.lastSwing=strike.lastStrike=undefined;
      Reflect.deleteProperty(world,'lastSwing');
      Reflect.deleteProperty(world,'lastStrike');
    }
    impacts.length = 0;
    track.length = 0;
    action.select(0);
    building.restore();
    walk.rubble(world.debris);
    if (landing) Object.assign(player,landing);
    eye = player.y;
  }
  function simulate(dt:number,time:number,axis?:[number,number],inspect=false) {
    let redraw = false;
    const revision=world.surfaceRevision;
    if (inspect && !track.length) track.push([player.x,player.y,player.z]);
    if (axis) walk(player,axis[0],axis[1],6*dt,false,dt);
    else input.step(dt, walk.control, time);
    action.step(time);
    if (bench.fire?.()) {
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
    const meter = bench.record ? {starts:0, solveMs:0} : undefined;
    const previous = impacts.length;
    let start = checking ? performance.now() : 0;
    const {hits:contacts,moving,collisions} = grip.step(camera.position, dir, buttons.tool === 2 && buttons.pressed, buttons.tool === 2 && buttons.active, meter);
    const shadow = before !== world.sign;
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
    stroke.update(world.tick,buttons);
    const changed = building.step() || impacted;
    if (changed || moving || revision!==world.surfaceRevision) {
      walk.rubble(world.debris);
      if (orchard) world.change('building:120');
      redraw = true;
    }
    buttons.pressed = false;
    if (checking) {
      timings.damage+=performance.now()-start;
      start=performance.now();
    }
    view.effects.tick(dt);
    if (checking) timings.effects+=performance.now()-start;
    if (meter) bench.record?.({...meter, ...grip.counts(), physicsMs,
      candidates:collisions.length, effective:impacts.length-previous});
    world.tick++;
    if (inspect) track.push([player.x,player.y,player.z]);
    return {redraw,shadow};
  }
  function stats() {
    return {bodies:Number(world.sign.detached)+world.debris.size, ...rubble.stats,
      secondary:building.secondary,stable:stable(),held:rubble.held,
      active:Number(!world.sign.sleeping)+[...world.debris].filter(d=>!d.body.isFixed() && !d.body.isSleeping()).length};
  }
  return {walk,grip,building,buttons,strike,impacts,track,timings,bench,cancel,rebuild,simulate,stats,
    control:input.push,action:action.push,get eye(){return eye;},get held(){return rubble.held;}};
}
