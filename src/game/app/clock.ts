export const STEP = 1 / 60;

export function fixedClock() {
  let pending = 0;
  return (seconds: number, simulate: (dt: number) => void) => {
    // 切回后台标签时最多补六步，避免长暂停触发追帧风暴。
    pending += Math.max(0, Math.min(6 * STEP, seconds));
    while (pending + 1e-10 >= STEP) {
      simulate(STEP);
      pending -= STEP;
    }
  };
}
