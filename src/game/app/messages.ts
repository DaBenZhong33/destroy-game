import type {Action,Control} from '../gameplay/commands.ts';
import type {Player} from '../gameplay/walk.ts';
import type {SignPose} from '../physics/sign.ts';
import type {WorldBlueprint} from '../world/state.ts';
import type {Simulation,SimulationView,ToolEvents} from './simulation.ts';
import type {Geometry} from './frames.ts';

type Effect = SimulationView['effects'];
export type VisualEvent =
  | {kind:'emit';data:Parameters<Effect['blocks']['emit']>}
  | {kind:'burst';data:Parameters<Effect['burst']>}
  | {kind:'impact';data:Parameters<Effect['impact']>}
  | {kind:'start';tool:number}
  | {kind:'swing';hit:boolean}
  | {kind:'reset'}
  | {kind:'tick';dt:number};

export function visuals() {
  const events:VisualEvent[]=[];
  const effects:Effect={
    blocks:{emit(...data){
      // 相机和残骸矩阵下一步会原地改写。保留实际落锤时的姿态。
      const cell=data[6];
      if (cell?.eye || cell?.matrix) data[6]={...cell,eye:cell.eye && {...cell.eye},matrix:cell.matrix?.clone()};
      data[2]=data[2].clone();
      events.push({kind:'emit',data});
    }},
    burst(...data){data[2]=data[2]?.clone();events.push({kind:'burst',data});},
    impact(...data){events.push({kind:'impact',data});},
    tick(dt){events.push({kind:'tick',dt});},
    reset(){events.length=0;},
  };
  const tools:ToolEvents={
    start(tool){events.push({kind:'start',tool});},
    swing(hit){events.push({kind:'swing',hit});},
    reset(){events.push({kind:'reset'});},
  };
  return {events,effects,tools};
}

export function present(events:VisualEvent[],effects:Effect,tools:ToolEvents) {
  for (const event of events) {
    switch (event.kind) {
      case 'emit': effects.blocks.emit(...event.data); break;
      case 'burst': effects.burst(...event.data); break;
      case 'impact': effects.impact(...event.data); break;
      case 'start': tools.start(event.tool); break;
      case 'swing': tools.swing(event.hit); break;
      case 'reset': tools.reset(); break;
      case 'tick': effects.tick(event.dt); break;
    }
  }
}

export type Init = {kind:'init';blueprint:WorldBlueprint;origin:number;checking:boolean;landing?:Partial<Player>};
export type Command =
  | {kind:'control';time:number;event:Control}
  | {kind:'action';time:number;event:Action}
  | {kind:'cancel';reason:string;time:number;tool:number}
  | {kind:'place';player:Player;position:number}
  | {kind:'pause';epoch:number;paused:boolean}
  | {kind:'rebuild';epoch:number;paused:boolean;pose?:SignPose;player?:Player}
  | {kind:'ack';epoch:number;seq:number};

export type Frame = {
  kind:'frame';epoch:number;stepTime:number;seq:number;position:number;full:boolean;
  tick:number;player:Player;eye:number;sign:SignPose;buttons:Simulation['buttons'];held:boolean;
  turned:number[];geometry?:Geometry;shadow:boolean;events:VisualEvent[];
  check?:Simulation['strike'] & {stats:ReturnType<Simulation['stats']>;timings:Simulation['timings'];
    impacts:Simulation['impacts'];look:object[]};
};
export type Response = Frame | {kind:'paused';epoch:number} | {kind:'error';message:string};
