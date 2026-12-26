export function actions(canvas: HTMLCanvasElement, onCancel:()=>void, enabled:(event?:Event)=>boolean) {
  const state = {tool: 0, pressed: false, active: false, single: false};
  let owner: number | 'key' | undefined;
  let mouseButton: number | undefined;
  let lastWheel = -Infinity, wheelDir = 0;
  function press(source: number | 'key', single = false) {
    if (owner !== undefined) return;
    owner = source;
    state.single = single;
    state.pressed = state.active = true;
  }
  function stop(source: typeof owner) {
    if (owner !== source) return;
    owner = undefined;
    mouseButton = undefined;
    state.active = false;
  }
  function cancel() {
    stop(owner);
    lastWheel = -Infinity;
    state.pressed = false;
    onCancel();
  }
  function select(index: number) {
    cancel();
    state.tool = (index + 3) % 3;
  }
  for (const button of document.querySelectorAll<HTMLElement>('[data-tool]')) {
    button.onclick = () => select(Number(button.dataset.tool));
  }
  canvas.addEventListener('wheel', e => {
    if (!enabled(e) || e.ctrlKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const direction = Math.sign(e.deltaY);
    if (direction !== wheelDir || e.timeStamp - lastWheel >= 85) select(state.tool + direction);
    lastWheel = e.timeStamp;
    wheelDir = direction;
  });
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || !enabled(e) || owner !== undefined) return;
    if (e.button === 0 && document.pointerLockElement === canvas) press(e.pointerId);
    else if (e.button === 2 && state.tool === 0) press(e.pointerId,true);
    if (owner === e.pointerId) mouseButton = e.button;
  });
  // 多键鼠标的中间一次松键不一定有 pointerup，按实际按键结束。
  window.addEventListener('mouseup', e => {
    if (e.button === mouseButton) stop(owner);
  });
  window.addEventListener('pointerup', e => stop(e.pointerId));
  window.addEventListener('pointercancel', e => { if (owner === e.pointerId) cancel(); });
  for (const id of ['use','fine']) {
    const button = document.getElementById(id)!;
    button.addEventListener('pointerdown', e => {
      if (!enabled(e) || owner !== undefined || (id === 'fine' && state.tool !== 0)) return;
      button.setPointerCapture(e.pointerId);
      press(e.pointerId, id === 'fine');
    });
    button.addEventListener('lostpointercapture', e => stop(e.pointerId));
  }
  window.addEventListener('keydown', e => {
    if (!enabled(e) || e.repeat) return;
    if (e.code === 'KeyF') press('key');
    if (/^Digit[1-3]$/.test(e.code)) select(Number(e.code.slice(-1)) - 1);
  });
  window.addEventListener('keyup', e => { if (e.code === 'KeyF') stop('key'); });
  return {state, cancel, select};
}
