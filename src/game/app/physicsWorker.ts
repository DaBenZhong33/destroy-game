import { WorldState } from '../world/state.ts';
import { encodeGeometry } from './frames.ts';
import { visuals, type Command, type Frame, type Init, type Response } from './messages.ts';
import { realtimeClock } from './realtime.ts';
import { simulation } from './simulation.ts';

function post(message:Response,transfer:Transferable[]=[]) {
  self.postMessage(message,{transfer});
}

async function start({blueprint,origin,checking,landing}:Init) {
  const world=new WorldState(blueprint,false);
  const {events,effects,tools}=visuals();
  const view={parts:new Map(blueprint.parts.map(p=>[p.id,p])),effects};
  const look:object[]=[],turned:number[]=[];
  const sim=await simulation(world,view,tools,checking,checking ? sample=>look.push(sample) : undefined,id=>turned.push(id));
  const offset=performance.timeOrigin-origin;
  let epoch=0,seq=0,position=0,timer:number|undefined;
  let stepTime=0;
  let waiting=false,paused=true,dirty=false,redraw=false,shadow=false;
  let encode=encodeGeometry(world);
  const clock=realtimeClock(()=>performance.now()+offset,(dt,time)=>{
    const result=sim.simulate(dt,time);
    stepTime=time;
    redraw ||= result.redraw;
    shadow ||= result.shadow;
    dirty=true;
  });

  // 一次只允许一份未确认的显示结果。等待绘制时继续计算，合并姿态但保留各步输入确认和特效。
  function publish(full=false) {
    if (!full && (waiting || paused || !dirty)) return;
    const geometry=full || redraw || world.fixedChanges?.size ? encode() : undefined;
    const {lastStrike,lastSwing}=sim.strike;
    const message:Frame={kind:'frame',epoch,stepTime,seq:++seq,position,full,tick:world.tick,player:world.player,
      eye:sim.eye,sign:world.sign,buttons:sim.buttons,held:sim.grip.rubble.held,turned,geometry,shadow,events,
      check:checking?{stats:sim.stats(),timings:sim.timings,impacts:sim.impacts,look,lastStrike,lastSwing}:undefined};
    post(message,geometry?[geometry.poses.buffer]:[]);
    dirty=redraw=shadow=false;
    waiting=true;
    events.length=turned.length=look.length=sim.impacts.length=0;
    sim.timings.physics=sim.timings.damage=sim.timings.effects=0;
  }
  function pump() {
    if (paused) return;
    const {delay}=clock.pump();
    publish();
    timer=setTimeout(pump,delay);
  }
  function restart(next:number,stop:boolean,rebuild:boolean,fixture?:Extract<Command,{kind:'rebuild'}>) {
    clearTimeout(timer);
    clock.pause();
    epoch=next;
    paused=stop;
    waiting=dirty=redraw=shadow=false;
    events.length=turned.length=look.length=sim.impacts.length=0;
    sim.cancel('pause',performance.now()+offset);
    if (rebuild) {
      position=0;
      stepTime=0;
      sim.rebuild(landing);
      if (fixture?.pose) sim.grip.restore(fixture.pose);
      if (fixture?.player) Object.assign(world.player,fixture.player);
    }
    // 恢复时先补全暂停边界上可能未被显示的固定件和动态盒。
    if (rebuild || (!stop && next>1)) {
      encode=encodeGeometry(world);
      publish(true);
    }
    if (stop) post({kind:'paused',epoch});
    else {
      clock.resume();
      pump();
    }
  }
  function receive({data:m}:MessageEvent<Command>) {
    switch (m.kind) {
      case 'ack':
        if (m.epoch===epoch && m.seq===seq) {
          waiting=false;
          publish();
        }
        break;
      case 'control': if (!paused) sim.control(m.time,m.event); break;
      case 'action': if (!paused) sim.action(m.time,m.event); break;
      case 'cancel': sim.cancel(m.reason,m.time,m.tool); break;
      case 'place':
        position=m.position;
        Object.assign(world.player,m.player);
        break;
      case 'pause': restart(m.epoch,m.paused,false); break;
      case 'rebuild': restart(m.epoch,m.paused,true,m); break;
    }
  }
  self.onmessage=receive;
  restart(0,true,true);
}

self.onmessage=({data}:MessageEvent<Init>)=>{
  start(data).catch(error=>post({kind:'error',message:String(error)}));
};
