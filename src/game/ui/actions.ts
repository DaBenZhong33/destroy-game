import type {Action} from '../gameplay/commands.ts';

export function actions(canvas:HTMLCanvasElement, push:(time:number, action:Action)=>void, enabled:(event?:Event)=>boolean) {
  let lastWheel = -Infinity, wheelDir = 0;
  function schedule(e:Event,action:Action) {
    if (enabled(e)) push(e.timeStamp,action);
  }
  for (const button of document.querySelectorAll<HTMLElement>('[data-tool]')) {
    button.onclick = e => schedule(e,{type:'select',index:Number(button.dataset.tool)});
  }
  canvas.addEventListener('wheel', e => {
    if (!enabled(e) || e.ctrlKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const direction = Math.sign(e.deltaY);
    if (direction !== wheelDir || e.timeStamp - lastWheel >= 85) schedule(e,{type:'wheel',direction});
    lastWheel = e.timeStamp;
    wheelDir = direction;
  });
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse') return;
    const {pointerId,button} = e;
    if ((button === 0 && document.pointerLockElement === canvas) || button === 2)
      schedule(e,{type:'press',source:pointerId,single:button===2,button});
  });
  // 多键鼠标的中间一次松键不一定有 pointerup，按实际按键结束。
  window.addEventListener('mouseup', e => schedule(e,{type:'mouseUp',button:e.button}));
  const release = (e:PointerEvent) => schedule(e,{type:'stop',source:e.pointerId});
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', e => schedule(e,{type:'cancel',source:e.pointerId}));
  for (const id of ['use','fine']) {
    const button = document.getElementById(id)!;
    button.addEventListener('pointerdown', e => {
      if (!enabled(e)) return;
      button.setPointerCapture(e.pointerId);
      schedule(e,{type:'press',source:e.pointerId,single:id==='fine'});
    });
    button.addEventListener('lostpointercapture', release);
  }
  window.addEventListener('keydown', e => {
    if (e.repeat) return;
    if (e.code === 'KeyF') schedule(e,{type:'press',source:'key'});
    if (/^Digit[1-3]$/.test(e.code)) schedule(e,{type:'select',index:Number(e.code.slice(-1))-1});
  });
  window.addEventListener('keyup', e => { if (e.code === 'KeyF') schedule(e,{type:'stop',source:'key'}); });
  return () => { lastWheel = -Infinity; };
}
