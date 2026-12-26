export const STEP = 1 / 60;

export function fixedClock(now = () => performance.now()) {
  let pending = 0;
  return (seconds: number, simulate: (dt: number, lag: number) => void) => {
    // 后台暂停最多积压六步。连续坍塌时分帧追赶，避免一帧连算六个昂贵的物理步。
    pending = Math.min(6 * STEP, pending + Math.max(0, seconds));
    const start = now();
    while (pending + 1e-10 >= STEP) {
      pending -= STEP;
      simulate(STEP, Math.max(0, pending));
      if (pending + 1e-10 >= STEP && now() - start >= 20) break;
    }
  };
}
