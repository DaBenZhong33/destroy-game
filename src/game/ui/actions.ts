export function actions(canvas: HTMLCanvasElement, onCancel:()=>void, enabled:(event?:Event)=>boolean) {
  const use = document.querySelector<HTMLElement>('#use')!;
  const state = {tool: 0, pressed: false, active: false, single: false};
  function press(single = false) {
    if (!enabled()) return;
    state.single = single;
    state.pressed = state.active = true;
  }
  const stop = () => { state.active = false; };
  function cancel() {
    stop();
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
  canvas.addEventListener('wheel', e => select(state.tool + Math.sign(e.deltaY)));
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || !enabled(e)) return;
    if (e.button === 0 && document.pointerLockElement === canvas) press();
    else if (e.button === 2 && state.tool === 0) press(true);
  });
  window.addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.button === (state.single ? 2 : 0)) stop(); });
  use.addEventListener('pointerdown', e => { use.setPointerCapture(e.pointerId); press(); });
  use.addEventListener('lostpointercapture', stop);
  use.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', e => {
    if (!enabled(e) || e.repeat) return;
    if (e.code === 'KeyF') press();
    if (/^Digit[1-3]$/.test(e.code)) select(Number(e.code.slice(-1)) - 1);
  });
  window.addEventListener('keyup', e => { if (e.code === 'KeyF') stop(); });
  canvas.addEventListener('pointercancel', cancel);
  return {state, cancel, select};
}
