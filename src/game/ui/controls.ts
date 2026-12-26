import { createIcons, Pause, Play, MapPin, ArrowUp } from 'lucide';
import type { Player } from '../gameplay/walk';

const mouseSensitivity = .0022, touchSensitivity = .005, pitchScale = .75;

export function controls(canvas: HTMLCanvasElement, player: Player, reset: () => void) {
  createIcons({icons: {Pause, Play, MapPin, ArrowUp}});
  let jump = false;
  document.querySelector('#jump')!.addEventListener('pointerdown', () => { jump = true; });
  const pause = document.querySelector('dialog')!;
  const stick = document.querySelector<HTMLElement>('#stick')!;
  const thumb = stick.firstElementChild as HTMLElement;
  const keys = new Set<string>();
  let drag: number | undefined, move: number | undefined, lastX = 0, lastY = 0;
  let sx = 0, sy = 0;
  const clearStick = () => {
    move = undefined;
    sx = sy = 0;
    thumb.style.transform = '';
  };
  function clear() {
    jump = false;
    keys.clear();
    drag = undefined;
    clearStick();
  }
  function toggle() {
    clear();
    if (pause.open) pause.close();
    else {
      document.exitPointerLock();
      pause.showModal();
    }
  }
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', clear);
  document.querySelector('#pause')!.addEventListener('click', toggle);
  document.querySelector('#resume')!.addEventListener('click', toggle);
  document.querySelector('#home')!.addEventListener('click', () => { reset(); toggle(); });
  window.addEventListener('keydown', e => {
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (!e.repeat) { e.preventDefault(); toggle(); }
    } else if (!pause.open) {
      if (e.code === 'Space' && !e.repeat) jump = true;
      keys.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    }
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (drag !== undefined || pause.open || document.pointerLockElement === canvas) return;
    lastX = e.clientX;
    lastY = e.clientY;
    drag = e.pointerId;
    canvas.setPointerCapture(drag);
    if (e.pointerType === 'mouse' && e.button === 0 && !document.pointerLockElement) {
      canvas.requestPointerLock?.()?.catch(() => { /* 未获授权时仍可拖动。 */ });
    }
  });
  function turn(dx: number, dy: number) {
    player.yaw -= dx;
    player.pitch = Math.min(1.48, Math.max(-1.48, player.pitch - dy));
  }
  canvas.addEventListener('pointermove', e => {
    if (pause.open) return;
    const locked = document.pointerLockElement === canvas;
    if (locked ? e.pointerType !== 'mouse' : drag !== e.pointerId) return;
    const sensitivity = e.pointerType === 'mouse' ? mouseSensitivity : touchSensitivity;
    const dx = locked ? e.movementX : e.clientX - lastX;
    const dy = locked ? e.movementY : e.clientY - lastY;
    turn(dx * sensitivity, dy * sensitivity * pitchScale);
    lastX = e.clientX;
    lastY = e.clientY;
  });
  const endDrag = (e: PointerEvent) => { if (drag === e.pointerId) drag = undefined; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('lostpointercapture', endDrag);
  document.addEventListener('pointerlockchange', () => { drag = undefined; });
  const steer = (e: PointerEvent) => {
    if (e.pointerId !== move) return;
    const b = stick.getBoundingClientRect();
    const x = e.clientX - b.x - b.width / 2, y = e.clientY - b.y - b.height / 2;
    const radius = b.width * .32;
    const scale = Math.max(radius, Math.hypot(x, y));
    sx = x / scale;
    sy = -y / scale;
    thumb.style.transform = `translate(${sx * radius}px,${-sy * radius}px)`;
  };
  stick.addEventListener('pointerdown', e => {
    if (move !== undefined) return;
    move = e.pointerId;
    stick.setPointerCapture(move);
    steer(e);
  });
  stick.addEventListener('pointermove', steer);
  stick.addEventListener('lostpointercapture', clearStick);
  const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b));
  return (dt: number, walk: (p: Player, x: number, z: number, distance: number, jump: boolean, dt: number) => void) => {
    if (pause.open) return;
    turn(axis('ArrowRight', 'ArrowLeft') * dt * 1.9, axis('ArrowDown', 'ArrowUp') * dt * 1.45);
    const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 6 : 3.5;
    walk(player, sx + axis('KeyD', 'KeyA'), sy + axis('KeyW', 'KeyS'), dt * speed, jump, dt);
    jump = false;
  };
}
