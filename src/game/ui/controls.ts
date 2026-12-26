import { createIcons, Pause, Play, MapPin, ArrowUp } from 'lucide';
import type { Player } from '../gameplay/walk';

const mouseSensitivity = .0022, touchSensitivity = .005, pitchScale = .75;

export function controls(canvas: HTMLCanvasElement, player: Player, reset: () => void, cancel: () => void,
                         trace?: (sample: object) => void) {
  createIcons({icons: {Pause, Play, MapPin, ArrowUp}});
  let jump = false;
  const pause = document.querySelector('dialog')!;
  let focused = document.hasFocus(), locked = false, pendingLock = false;
  let since = 0, pointerSince = 0;
  const enabled = (event?: Event) => focused && !document.hidden && !pause.open &&
    (!event || event.timeStamp >= since);
  document.querySelector('#jump')!.addEventListener('pointerdown', e => { if (enabled(e)) jump = true; });
  const stick = document.querySelector<HTMLElement>('#stick')!;
  const thumb = stick.firstElementChild as HTMLElement;
  const keys = new Map<string,number>();
  let drag: number | undefined, move: number | undefined, lastX = 0, lastY = 0;
  let sx = 0, sy = 0, sprint = false;
  const clearStick = () => {
    move = undefined;
    sx = sy = 0;
    sprint = false;
    stick.classList.remove('sprint');
    thumb.style.transform = '';
  };
  function clear(reason: string, time = performance.now()) {
    since = Math.max(since, time);
    pendingLock = false;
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
      if (e.code === 'Space') jump = true;
      keys.set(e.code, e.timeStamp);
    }
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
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
    player.yaw -= dx;
    const before = player.pitch;
    if (dy) player.pitch = Math.min(1.48, Math.max(-1.48, before - dy));
    trace?.({source, time, x, y, locked, focused, dx:-dx, dy:player.pitch-before, yaw:player.yaw, pitch:player.pitch});
  }
  canvas.addEventListener('pointermove', e => {
    // 不混用相对位移和页面坐标，也不对正常快速甩动做限幅。
    if (!enabled(e) || e.timeStamp < pointerSince || locked !== (document.pointerLockElement === canvas)) return;
    if (locked ? e.pointerType !== 'mouse' : drag !== e.pointerId) return;
    const sensitivity = e.pointerType === 'mouse' ? mouseSensitivity : touchSensitivity;
    const dx = locked ? e.movementX : e.clientX - lastX;
    const dy = locked ? e.movementY : e.clientY - lastY;
    turn(locked ? 'lock' : e.pointerType, dx, dy, dx * sensitivity, dy * sensitivity * pitchScale, e.timeStamp);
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
    sx = x * scale;
    sy = -y * scale;
    sprint = tilt >= (sprint ? .75 : .88);
    stick.classList.toggle('sprint', sprint);
    thumb.style.transform = `translate(${sx * radius}px,${-sy * radius}px)`;
  };
  stick.addEventListener('pointerdown', e => {
    if (move !== undefined || !enabled(e)) return;
    move = e.pointerId;
    stick.setPointerCapture(move);
    steer(e);
  });
  stick.addEventListener('pointermove', steer);
  const endMove = (e: PointerEvent) => { if (e.pointerId === move) clearStick(); };
  stick.addEventListener('pointerup', endMove);
  stick.addEventListener('pointercancel', endMove);
  stick.addEventListener('lostpointercapture', endMove);
  function step(dt: number, walk: (p: Player, x: number, z: number, distance: number, jump: boolean, dt: number) => void,
                time = Infinity) {
    const down = (key: string) => keys.has(key) && keys.get(key)! <= time;
    const axis = (a: string, b: string) => Number(down(a)) - Number(down(b));
    const x = axis('ArrowRight', 'ArrowLeft'), y = axis('ArrowDown', 'ArrowUp');
    turn('keyboard', x, y, x * dt * 1.9, y * dt * 1.45, time);
    const speed = sprint || down('ShiftLeft') || down('ShiftRight') ? 6 : 3.5;
    walk(player, sx + axis('KeyD', 'KeyA'), sy + axis('KeyW', 'KeyS'), dt * speed, jump, dt);
    jump = false;
  }
  return {step, clear, enabled};
}
