import { createIcons, Pause, Play, MapPin, ArrowUp } from 'lucide';
import type { Player } from '../gameplay/walk';
import { rotate, type Control } from '../gameplay/commands.ts';

const mouseSensitivity = .0022, touchSensitivity = .005, pitchScale = .75;

export function controls(canvas: HTMLCanvasElement, player: Player, reset: () => void,
                         cancel:(reason:string,time:number)=>void, push:(time:number,event:Control)=>void,
                         trace?: (sample: object) => void) {
  createIcons({icons: {Pause, Play, MapPin, ArrowUp}});
  type Turn = Extract<Control,{type:'turn'}>;
  const pending = new Map<number,Turn>();
  let turnId = 0;
  const pause = document.querySelector('dialog')!;
  let focused = document.hasFocus(), locked = false, pendingLock = false;
  let since = 0, pointerSince = 0;
  const enabled = (event?: Event) => focused && !document.hidden && !pause.open &&
    (!event || event.timeStamp >= since);
  document.querySelector('#jump')!.addEventListener('pointerdown', e => {
    if (enabled(e)) push(e.timeStamp,{type:'jump'});
  });
  const stick = document.querySelector<HTMLElement>('#stick')!;
  const thumb = stick.firstElementChild as HTMLElement;
  let drag: number | undefined, move: number | undefined, lastX = 0, lastY = 0;
  let outer = false;
  const clearStick = () => {
    move = undefined;
    outer = false;
    stick.classList.remove('sprint');
    thumb.style.transform = '';
  };
  function clear(reason: string, time = performance.now()) {
    since = Math.max(since, time);
    pendingLock = false;
    pending.clear();
    drag = undefined;
    clearStick();
    cancel(reason,time);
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
  // 导览与暂停共用同一个对话框。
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
      if (e.code === 'Space') push(e.timeStamp,{type:'jump'});
      else push(e.timeStamp,{type:'key',code:e.code,down:true});
    }
  });
  window.addEventListener('keyup', e => {
    if (enabled(e)) push(e.timeStamp,{type:'key',code:e.code,down:false});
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
  canvas.addEventListener('pointermove', e => {
    // 不混用相对位移和页面坐标，也不对正常快速甩动做限幅。
    if (!enabled(e) || e.timeStamp < pointerSince || locked !== (document.pointerLockElement === canvas)) return;
    if (locked ? e.pointerType !== 'mouse' : drag !== e.pointerId) return;
    const sensitivity = e.pointerType === 'mouse' ? mouseSensitivity : touchSensitivity;
    const dx = locked ? e.movementX : e.clientX - lastX;
    const dy = locked ? e.movementY : e.clientY - lastY;
    if (Number.isFinite(dx) && Number.isFinite(dy)) {
      const event:Turn = {
        id:++turnId,type:'turn',source:locked ? 'lock' : e.pointerType, x:dx, y:dy,
        dx:dx*sensitivity, dy:dy*sensitivity*pitchScale,
      };
      pending.set(event.id,event);
      push(e.timeStamp,event);
    }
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
    push(e.timeStamp,{type:'move',x:x*scale,y:-y*scale,sprint:outer});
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
    push(e.timeStamp,{type:'move',x:0,y:0,sprint:false});
  };
  stick.addEventListener('pointerup', endMove);
  stick.addEventListener('pointercancel', endMove);
  stick.addEventListener('lostpointercapture', endMove);
  // 只预览尚未被物理步消费的转角，避免回传姿态和本帧鼠标位移重复叠加。
  function view() {
    const pose = {yaw:player.yaw,pitch:player.pitch};
    for (const turn of pending.values()) rotate(pose,turn.dx,turn.dy);
    return pose;
  }
  return {clear,enabled,view,turned:(id:number)=>pending.delete(id)};
}
