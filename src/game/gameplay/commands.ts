import type { Player } from './walk.ts';
import { inputQueue } from '../ui/inputQueue.ts';

export type Control =
  | {type:'key'; code:string; down:boolean}
  | {type:'jump'}
  | {type:'move'; x:number; y:number; sprint:boolean}
  | {type:'turn'; id:number; source:string; x:number; y:number; dx:number; dy:number};

export function rotate(view: Pick<Player,'yaw'|'pitch'>, dx:number, dy:number) {
  view.yaw -= dx;
  if (dy) view.pitch = Math.min(1.48, Math.max(-1.48, view.pitch - dy));
}

export function motionCommands(player:Player, trace?:(sample:object)=>void, turned?:(id:number)=>void) {
  const queue = inputQueue<Control>();
  const keys = new Set<string>();
  let sx = 0, sy = 0, sprint = false, jump = false;
  function clear(reason:string,time:number) {
    if (reason === 'unlock' || reason === 'beforetoggle') {
      queue.consume(time,(event,at)=>{ if (event.type === 'turn') apply(event,at); });
    }
    queue.clear();
    sx = sy = 0;
    sprint = jump = false;
    keys.clear();
  }
  function turn(source: string, x: number, y: number, dx: number, dy: number, time: number) {
    if ((!dx && !dy) || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const before = player.pitch;
    rotate(player,dx,dy);
    trace?.({source, time, x, y, dx:-dx, dy:player.pitch-before, yaw:player.yaw, pitch:player.pitch});
  }
  function apply(event:Control, time:number) {
    switch (event.type) {
      case 'key': if (event.down) keys.add(event.code); else keys.delete(event.code); break;
      case 'jump': jump = true; break;
      case 'move': sx = event.x; sy = event.y; sprint = event.sprint; break;
      case 'turn': turned?.(event.id); turn(event.source,event.x,event.y,event.dx,event.dy,time); break;
    }
  }
  function step(dt: number, walk: (p: Player, x: number, z: number, distance: number, jump: boolean, dt: number) => void,
                time:number) {
    queue.consume(time,apply);
    const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b));
    const x = axis('ArrowRight', 'ArrowLeft'), y = axis('ArrowDown', 'ArrowUp');
    turn('keyboard', x, y, x * dt * 1.9, y * dt * 1.45, time);
    const speed = sprint || keys.has('ShiftLeft') || keys.has('ShiftRight') ? 6 : 3.5;
    walk(player, sx + axis('KeyD', 'KeyA'), sy + axis('KeyW', 'KeyS'), dt * speed, jump, dt);
    jump = false;
  }
  return {step,clear,push:queue.push};
}

type Source = number | 'key';
export type Action =
  | {type:'select'; index:number}
  | {type:'wheel'; direction:number}
  | {type:'press'; source:Source; single?:boolean; button?:number}
  | {type:'stop'|'cancel'; source:Source}
  | {type:'mouseUp'; button:number};

export function toolCommands(onCancel:()=>void) {
  const queue = inputQueue<Action>();
  const state = {tool: 0, pressed: false, active: false, single: false};
  let owner: Source | undefined;
  let mouseButton: number | undefined;
  function press(source:Source, single = false, button?:number) {
    if (owner !== undefined || (single && state.tool !== 0)) return;
    owner = source;
    mouseButton = button;
    state.single = single;
    state.pressed = state.active = true;
  }
  function stop(source: typeof owner) {
    if (owner !== source) return;
    owner = undefined;
    mouseButton = undefined;
    state.active = false;
  }
  function reset() {
    stop(owner);
    state.pressed = false;
    onCancel();
  }
  function cancel() {
    queue.clear();
    reset();
  }
  function select(index: number) {
    // 切换时只中止当前动作，保留排在换挡之后的攻击。
    reset();
    state.tool = (index + 3) % 3;
  }
  function apply(event:Action) {
    switch (event.type) {
      case 'select': select(event.index); break;
      case 'wheel': select(state.tool+event.direction); break;
      case 'press': press(event.source,event.single,event.button); break;
      case 'stop': stop(event.source); break;
      case 'cancel': if (owner===event.source) reset(); break;
      case 'mouseUp': if (event.button===mouseButton) stop(owner); break;
    }
  }
  return {state,cancel,select,push:queue.push,step:(time:number)=>queue.consume(time,apply)};
}
