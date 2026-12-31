import { STEP } from './clock.ts';

const stepMs = STEP*1000;

// 活跃时保留因长步积累的时间。每次最多追六步，并给输入和暂停消息让出事件循环。
export function realtimeClock(now:()=>number, simulate:(dt:number,time:number)=>void) {
  let next = Infinity;
  function pump() {
    const start=now();
    let steps=0;
    while (start+1e-6>=next && steps<6) {
      simulate(STEP,next);
      next+=stepMs;
      steps++;
      if (now()-start>=stepMs) break;
    }
    return {steps,delay:Math.max(0,next-now())};
  }
  return {pump,pause(){next=Infinity;},resume(){next=now()+stepMs;}};
}
