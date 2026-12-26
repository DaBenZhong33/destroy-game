import { createIcons, Pause, Play, MapPin, ArrowUp } from 'lucide';
import type { Player } from '../gameplay/walk';
import { inputQueue } from './inputQueue.ts';

const mouseSensitivity = .0022, touchSensitivity = .005, pitchScale = .75;
type Control =
  | {type:'key'; code:string; down:boolean}
  | {type:'jump'}
  | {type:'move'; x:number; y:number; sprint:boolean}
  | {type:'turn'; source:string; x:number; y:number; dx:number; dy:number};

function rotate(view: Pick<Player,'yaw'|'pitch'>, dx:number, dy:number) {
  view.yaw -= dx;
  if (dy) view.pitch = Math.min(1.48, Math.max(-1.48, view.pitch - dy));
}

export function controls(canvas: HTMLCanvasElement, player: Player, reset: () => void, cancel: () => void,
                         trace?: (sample: object) => void) {
  createIcons({icons: {Pause, Play, MapPin, ArrowUp}});
  let jump = false;
  const queue = inputQueue<Control>();
  const pause = document.querySelector('dialog')!;
  let focused = document.hasFocus(), locked = false, pendingLock = false;
  let since = 0, pointerSince = 0;
  const enabled = (event?: Event) => focused && !document.hidden && !pause.open &&
    (!event || event.timeStamp >= since);
  document.querySelector('#jump')!.addEventListener('pointerdown', e => {
    if (enabled(e)) queue.push(e.timeStamp,{type:'jump'});
  });
  const stick = document.querySelector<HTMLElement>('#stick')!;
  const thumb = stick.firstElementChild as HTMLElement;
  const keys = new Set<string>();
  let drag: number | undefined, move: number | undefined, lastX = 0, lastY = 0;
  let sx = 0, sy = 0, sprint = false, outer = false;
  const clearStick = () => {
    move = undefined;
    outer = false;
    stick.classList.remove('sprint');
    thumb.style.transform = '';
  };
  function clear(reason: string, time = performance.now()) {
    since = Math.max(since, time);
    pendingLock = false;
    // 正常退出时保留最后看到的朝向，但不要在切换时触发跳跃或攻击。
    if (reason === 'unlock' || reason === 'beforetoggle') {
      queue.consume(time,(event,at)=>{ if (event.type === 'turn') apply(event,at); });
    }
    queue.clear();
    sx = sy = 0;
    sprint = false;
    jump = false;
    keys.clear();
    drag = undefined;
    clearStick();
    cancel();
    trace?.({reason, since, locked, focused, yaw:player.yaw, pitch:player.pitch});
  }
  function toggle() {
    if (pause.open) pause.close();
    else pause.showModal();
  }
  function suspend(e: Event) {
    clear(e.type, e.timeStamp);
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }
  // 导览与存档也会直接打开同一个对话框。
  pause.addEventListener('beforetoggle', suspend);
  window.addEventListener('blur', e => { focused = false; suspend(e); });
  window.addEventListener('focus', e => { focused = true; since = Math.max(since, e.timeStamp); });
  document.addEventListener('visibilitychange', suspend);
  document.querySelector('#pause')!.addEventListener('click', toggle);
  document.querySelector('#resume')!.addEventListener('click', toggle);
  document.querySelector('#home')!.addEventListener('click', () => { reset(); toggle(); });
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (!e.repeat) { e.preventDefault(); toggle(); }
    } else if (enabled(e)) {
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'Space') queue.push(e.timeStamp,{type:'jump'});
      else queue.push(e.timeStamp,{type:'key',code:e.code,down:true});
    }
  });
  window.addEventListener('keyup', e => {
    if (enabled(e)) queue.push(e.timeStamp,{type:'key',code:e.code,down:false});
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (drag !== undefined || !enabled(e) || document.pointerLockElement === canvas || e.button === 2) return;
    pointerSince = e.timeStamp;
    lastX = e.clientX;
    lastY = e.clientY;
    drag = e.pointerId;
    canvas.setPointerCapture(drag);
    if (e.pointerType === 'mouse' && e.button === 0 && !pendingLock && canvas.requestPointerLock) {
      pendingLock = true;
      canvas.requestPointerLock()?.catch(() => { pendingLock = false; });
    }
  });
  function turn(source: string, x: number, y: number, dx: number, dy: number, time: number) {
    if ((!dx && !dy) || !Number.isFinite(dx) || !Number.isFinite(dy)) return;
    const before = player.pitch;
    rotate(player,dx,dy);
    trace?.({source, time, x, y, locked, focused, dx:-dx, dy:player.pitch-before, yaw:player.yaw, pitch:player.pitch});
  }
  canvas.addEventListener('pointermove', e => {
    // 不混用相对位移和页面坐标，也不对正常快速甩动做限幅。
    if (!enabled(e) || e.timeStamp < pointerSince || locked !== (document.pointerLockElement === canvas)) return;
    if (locked ? e.pointerType !== 'mouse' : drag !== e.pointerId) return;
    const sensitivity = e.pointerType === 'mouse' ? mouseSensitivity : touchSensitivity;
    const dx = locked ? e.movementX : e.clientX - lastX;
    const dy = locked ? e.movementY : e.clientY - lastY;
    if (Number.isFinite(dx) && Number.isFinite(dy)) queue.push(e.timeStamp,{
      type:'turn',source:locked ? 'lock' : e.pointerType, x:dx, y:dy,
      dx:dx*sensitivity, dy:dy*sensitivity*pitchScale,
    });
    lastX = e.clientX;
    lastY = e.clientY;
  });
  const endDrag = (e: PointerEvent) => { if (drag === e.pointerId) drag = undefined; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('lostpointercapture', endDrag);
  document.addEventListener('pointerlockerror', () => { pendingLock = false; });
  document.addEventListener('pointerlockchange', e => {
    drag = undefined;
    pointerSince = e.timeStamp;
    locked = document.pointerLockElement === canvas;
    if (!locked) clear('unlock', e.timeStamp);
    else if (!pendingLock || !enabled()) document.exitPointerLock();
    else trace?.({reason:'lock', time:e.timeStamp});
    pendingLock = false;
  });
  const steer = (e: PointerEvent) => {
    if (e.pointerId !== move || !enabled(e)) return;
    const b = stick.getBoundingClientRect();
    const x = e.clientX - b.x - b.width / 2, y = e.clientY - b.y - b.height / 2;
    const radius = b.width * .32;
    const length = Math.hypot(x,y);
    const tilt = length / (b.width / 2);
    const scale = Math.min(1, Math.max(0, (tilt - .1) / .58)) / Math.max(1,length);
    outer = tilt >= (outer ? .75 : .88);
    queue.push(e.timeStamp,{type:'move',x:x*scale,y:-y*scale,sprint:outer});
    stick.classList.toggle('sprint', outer);
    thumb.style.transform = `translate(${x * scale * radius}px,${y * scale * radius}px)`;
  };
  stick.addEventListener('pointerdown', e => {
    if (move !== undefined || !enabled(e)) return;
    move = e.pointerId;
    stick.setPointerCapture(move);
    steer(e);
  });
  stick.addEventListener('pointermove', steer);
  const endMove = (e: PointerEvent) => {
    if (e.pointerId !== move) return;
    clearStick();
    queue.push(e.timeStamp,{type:'move',x:0,y:0,sprint:false});
  };
  stick.addEventListener('pointerup', endMove);
  stick.addEventListener('pointercancel', endMove);
  stick.addEventListener('lostpointercapture', endMove);
  function apply(event:Control, time:number) {
    switch (event.type) {
      case 'key': if (event.down) keys.add(event.code); else keys.delete(event.code); break;
      case 'jump': jump = true; break;
      case 'move': sx = event.x; sy = event.y; sprint = event.sprint; break;
      case 'turn': turn(event.source,event.x,event.y,event.dx,event.dy,time); break;
    }
  }
  // 仅渲染预览未到物理步的指针增量，不将未来的转角写回玩家和落锤射线。
  function view() {
    const pose = {yaw:player.yaw,pitch:player.pitch};
    for (const {value} of queue.pending) {
      if (value.type === 'turn') rotate(pose,value.dx,value.dy);
    }
    return pose;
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
  return {step, clear, enabled, view};
}
