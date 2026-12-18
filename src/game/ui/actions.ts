export function actions(canvas: HTMLCanvasElement, onCancel:()=>void) {
  const dialog = document.querySelector('dialog')!;
  const use = document.querySelector<HTMLElement>('#use')!;
  const state = {tool: 0, pressed: false, active: false};
  function press() {
    if (dialog.open) return;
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
    if (e.pointerType === 'mouse' && e.button === 0) press();
  });
  window.addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.button === 0) stop(); });
  use.addEventListener('pointerdown', e => { use.setPointerCapture(e.pointerId); press(); });
  use.addEventListener('lostpointercapture', stop);
  use.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', e => {
    if (dialog.open || e.repeat) return;
    if (e.code === 'KeyF') press();
    if (/^Digit[1-3]$/.test(e.code)) select(Number(e.code.slice(-1)) - 1);
  });
  window.addEventListener('keyup', e => { if (e.code === 'KeyF') stop(); });
  window.addEventListener('blur', cancel);
  canvas.addEventListener('pointercancel', cancel);
  document.addEventListener('pointerlockchange', () => {
    if (!document.pointerLockElement) cancel();
  });
  document.addEventListener('visibilitychange', cancel);
  return {state, cancel, select};
}
