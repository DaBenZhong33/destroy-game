// DOM 事件与 RAF 共用毫秒时间轴。同一时刻保持派发顺序；迟到的事件不回滚已完成的物理步。
export function inputQueue<T>() {
  const pending: {time:number; value:T}[] = [];
  function push(time:number, value:T) {
    let i = pending.length;
    while (i && pending[i-1].time > time) i--;
    pending.splice(i, 0, {time,value});
  }
  function consume(until:number, apply:(value:T,time:number)=>void) {
    let count = 0;
    // 避免 1/60 秒换算的浮点误差把恰在步末的事件推迟一整步。
    while (count < pending.length && pending[count].time <= until + 1e-6) {
      const {time,value} = pending[count++];
      apply(value,time);
    }
    if (count) pending.splice(0,count);
  }
  return {push,consume,pending,clear:()=>{ pending.length = 0; }};
}
