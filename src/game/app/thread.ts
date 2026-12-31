import {Vector3} from 'three/webgpu';
import type {VisibleWorld} from '../world/state.ts';
import type {Player} from '../gameplay/walk.ts';
import type {SignPose} from '../physics/sign.ts';
import type {Action,Control} from '../gameplay/commands.ts';
import type {Simulation,SimulationView,ToolEvents} from './simulation.ts';
import {present,type Command,type Init,type Response} from './messages.ts';
import {decodeGeometry} from './frames.ts';

export async function physicsThread(source:string,world:VisibleWorld,view:SimulationView,tools:ToolEvents,
                                    landing:Partial<Player>|undefined,trace:((sample:object)=>void)|undefined,
                                    turned:(id:number)=>void,failure:(error:Error)=>void) {
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  let worker:Worker;
  try {
    worker=new Worker(url,{name:'街区物理'});
  } finally {
    URL.revokeObjectURL(url);
  }
  let lastSwing:number|undefined;
  const decoder=decodeGeometry(world,view.parts);
  const buttons={tool:0,pressed:false,active:false,single:false};
  const timings={physics:0,damage:0,effects:0,render:0};
  const accumulated={physics:0,damage:0,effects:0};
  const impacts:Simulation['impacts']=[];
  const empty={bodies:0,splits:0,impacts:0,secondary:0,stable:true,held:false,active:0};
  let stats=empty,eye=world.player.y,held=false;
  let closed=false,started=false,paused=true,dirty=false,shadow=false;
  let epoch=0,seq=0,position=0;
  let resolve:()=>void,reject:(error:Error)=>void;
  const ready=new Promise<void>((ok,no)=>{resolve=ok;reject=no;});
  const send=(m:Command)=>{ if (!closed) worker.postMessage(m); };
  const state={epoch:0,paused:true,seq:0,rejected:0,tool:0,stepTime:0};

  function dispose() {
    closed=true;
    worker.terminate();
  }
  function fail(error:Error) {
    dispose();
    if (started) failure(error);
    else reject(error);
  }
  worker.onerror=event=>fail(new Error(event.message || '物理线程启动失败'));
  worker.onmessageerror=()=>fail(new Error('物理线程数据读取失败'));
  worker.onmessage=({data:m}:MessageEvent<Response>)=>{
    if (closed) return;
    if (m.kind==='error') return fail(new Error(m.message));
    if (m.epoch!==epoch || (m.kind==='frame' && m.seq<=seq)) {
      state.rejected++;
      return;
    }
    if (m.kind==='paused') {
      state.paused=true;
      return;
    }
    seq=state.seq=m.seq;
    state.paused=paused;
    if (m.geometry) {
      decoder.apply(m.geometry,m.full);
      dirty=true;
    }
    shadow ||= m.shadow;
    world.tick=m.tick;
    world.sign=m.sign;
    held=m.held;
    if (m.position===position) {
      Object.assign(world.player,m.player);
      eye=m.eye;
    }
    Object.assign(buttons,m.buttons);
    state.tool=m.buttons.tool;
    state.stepTime=m.stepTime;
    for (const id of m.turned) turned(id);
    const before=trace ? performance.now():0;
    present(m.events,view.effects,tools);
    if (m.check) {
      stats=m.check.stats;
      impacts.push(...m.check.impacts);
      for (const sample of m.check.look) trace?.(sample);
      if (m.check.lastSwing && m.check.lastSwing.tick!==lastSwing) {
        lastSwing=m.check.lastSwing.tick;
        const strike=m.check.lastStrike;
        if (strike) strike.point=new Vector3().copy(strike.point);
        Object.assign(world,{lastStrike:strike,lastSwing:m.check.lastSwing});
      }
      accumulated.physics+=m.check.timings.physics;
      accumulated.damage+=m.check.timings.damage;
      accumulated.effects+=performance.now()-before;
    }
    send({kind:'ack',epoch,seq});
    if (!started) {
      started=true;
      resolve();
    }
  };
  const init:Init={kind:'init',blueprint:world.blueprint,origin:performance.timeOrigin,checking:!!trace,landing};
  try {
    worker.postMessage(init);
    await ready;
  } catch (error) {
    dispose();
    throw error;
  }
  const initialSign=world.sign;
  const initialFixed=new Map(world.remnants);

  function pause(stop:boolean) {
    if (paused===stop || closed) return;
    paused=stop;
    state.epoch=++epoch;
    tools.reset();
    buttons.active=buttons.pressed=false;
    send({kind:'pause',epoch,paused});
  }
  function rebuild(player?:Player,pose?:SignPose) {
    state.epoch=++epoch;
    position=0;
    tools.reset();
    view.effects.reset();
    impacts.length=0;
    lastSwing=undefined;
    Reflect.deleteProperty(world,'lastSwing');
    Reflect.deleteProperty(world,'lastStrike');
    decoder.clear();
    world.reset(false);
    for (const [id,boxes] of initialFixed) world.remnants.set(id,boxes);
    world.refreshSurfaces(initialFixed.keys());
    Object.assign(world.player,player??landing);
    world.sign=pose??initialSign;
    eye=world.player.y;
    held=false;
    buttons.tool=0;
    buttons.active=buttons.pressed=buttons.single=false;
    stats=empty;
    dirty=shadow=true;
    send({kind:'rebuild',epoch,paused,player,pose});
  }
  function place() {
    eye=world.player.y;
    send({kind:'place',position:++position,player:world.player});
  }
  function consume() {
    const result={redraw:dirty,shadow};
    Object.assign(timings,accumulated);
    accumulated.physics=accumulated.damage=accumulated.effects=0;
    dirty=shadow=false;
    return result;
  }
  return {buttons,impacts,timings,stats:()=>stats,consume,state,dispose,pause,rebuild,place,
    get eye(){return eye;},get held(){return held;},
    action:(time:number,event:Action)=>send({kind:'action',time,event}),
    control:(time:number,event:Control)=>send({kind:'control',time,event}),
    cancel:(reason:string,time:number,tool:number)=>send({kind:'cancel',reason,time,tool})};
}
