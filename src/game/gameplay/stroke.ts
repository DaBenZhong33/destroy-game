// 按固定步结算，短按松开后仍落锤；回收期间最多缓冲下一击。
export function strokes(start: (tool:number)=>void, strike: (area:boolean,single:boolean)=>void) {
  let contact = Infinity, repeat = 0, nextTap = 0, queued = false;
  let single = false;
  function reset() {
    contact = Infinity;
    repeat = nextTap = 0;
    queued = false;
  }
  function update(tick:number, input:{tool:number;pressed:boolean;active:boolean;single?:boolean}) {
    if (input.tool === 2) return;
    if (input.tool === 1) {
      if (input.pressed || (input.active && tick >= repeat)) {
        start(1);
        strike(true,false);
        repeat = tick + 10;
      }
      return;
    }
    if (input.pressed) queued = true;
    if (tick >= contact) {
      contact = Infinity;
      strike(false,single);
    }
    if (tick < nextTap || (!queued && !(input.active && tick >= repeat))) return;
    start(0);
    single = !!input.single;
    contact = tick + 3;
    nextTap = tick + 9;
    repeat = tick + (single ? 9 : 16);
    queued = false;
  }
  return {update,reset};
}
