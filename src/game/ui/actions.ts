import { inputQueue } from './inputQueue.ts';

type Source = number | 'key';

export function actions(canvas: HTMLCanvasElement, onCancel:()=>void, enabled:(event?:Event)=>boolean) {
  const queue = inputQueue<()=>void>();
  const state = {tool: 0, pressed: false, active: false, single: false};
  let owner: Source | undefined;
  let mouseButton: number | undefined;
  let lastWheel = -Infinity, wheelDir = 0;

  function schedule(e:Event, apply:()=>void) {
    if (enabled(e)) queue.push(e.timeStamp,apply);
  }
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
    lastWheel = -Infinity;
    reset();
  }
  function select(index: number) {
    // 切换时只中止当前动作，保留排在换挡之后的攻击。
    reset();
    state.tool = (index + 3) % 3;
  }
  for (const button of document.querySelectorAll<HTMLElement>('[data-tool]')) {
    button.onclick = e => schedule(e,()=>select(Number(button.dataset.tool)));
  }
  canvas.addEventListener('wheel', e => {
    if (!enabled(e) || e.ctrlKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const direction = Math.sign(e.deltaY);
    if (direction !== wheelDir || e.timeStamp - lastWheel >= 85) schedule(e,()=>select(state.tool + direction));
    lastWheel = e.timeStamp;
    wheelDir = direction;
  });
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse') return;
    const {pointerId,button} = e;
    if ((button === 0 && document.pointerLockElement === canvas) || button === 2)
      schedule(e,()=>press(pointerId,button===2,button));
  });
  // 多键鼠标的中间一次松键不一定有 pointerup，按实际按键结束。
  window.addEventListener('mouseup', e => schedule(e,()=>{
    if (e.button === mouseButton) stop(owner);
  }));
  const release = (e:PointerEvent) => schedule(e,()=>stop(e.pointerId));
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', e => schedule(e,()=>{ if (owner === e.pointerId) reset(); }));
  for (const id of ['use','fine']) {
    const button = document.getElementById(id)!;
    button.addEventListener('pointerdown', e => {
      if (!enabled(e)) return;
      button.setPointerCapture(e.pointerId);
      schedule(e,()=>press(e.pointerId, id === 'fine'));
    });
    button.addEventListener('lostpointercapture', release);
  }
  window.addEventListener('keydown', e => {
    if (e.repeat) return;
    if (e.code === 'KeyF') schedule(e,()=>press('key'));
    if (/^Digit[1-3]$/.test(e.code)) schedule(e,()=>select(Number(e.code.slice(-1)) - 1));
  });
  window.addEventListener('keyup', e => { if (e.code === 'KeyF') schedule(e,()=>stop('key')); });
  return {state, cancel, select, step:(time:number)=>queue.consume(time,apply=>apply())};
}
