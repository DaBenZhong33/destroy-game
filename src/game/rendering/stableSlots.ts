// 每个盒仅有一个归属。保留仍在原槽的盒，删除后用新增盒和尾部盒填满空位。
export function stableSlots<T extends object>() {
  const order:T[]=[];
  const next=new Set<T>();
  const holes:number[]=[];
  function pack(reset=false) {
    if (reset) order.length=0;
    const kept=Math.min(order.length,next.size);
    order.length=kept;
    for (let i=0;i<kept;i++) if (!next.delete(order[i])) holes.push(i);
    let index=0;
    for (const entry of next) {
      if (index<holes.length) order[holes[index++]]=entry;
      else order.push(entry);
    }
    holes.length=0;
    next.clear();
    return order;
  }
  return {next,pack};
}
