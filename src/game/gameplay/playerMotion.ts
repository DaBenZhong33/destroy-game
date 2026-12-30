import type { Player } from './walk.ts';

type Direction = {x: number; z: number};
type Landing = Pick<Player, 'x' | 'y' | 'z'>;
type Movement = {
  step(player: Player, dx: number, dz: number, jump: boolean, dt: number, intent: Direction): 'escape' | void;
  ledge(player: Player, ux: number, uz: number): Landing | undefined;
  canClimb(player: Player, landing: Landing): boolean;
};

// 仅保存真人输入的瞬时状态，不能随存档恢复，也不影响规划器指定的精确位移。
export function playerMotion({step, ledge, canClimb}: Movement) {
  let vx = 0, vz = 0, brake = 0;
  let nx = 0, nz = 0;
  let grace = 0, buffered = 0;
  let landing: Landing | undefined;
  function cancel() {
    vx = vz = nx = nz = brake = grace = buffered = 0;
    landing = undefined;
  }

  function climb(p: Player, target: Landing, dt: number) {
    p.grounded = false;
    p.vy = 0;
    // 先抬脚越过棱边，再向前落稳。转头不改变已确认的攀爬路线。
    if (p.y < target.y) {
      p.y = Math.min(target.y, p.y + 5.4 * dt);
      return;
    }
    const dx = target.x - p.x, dz = target.z - p.z;
    const fraction = Math.min(1, 4.8 * dt / Math.hypot(dx, dz));
    p.x += dx * fraction;
    p.z += dz * fraction;
    if (fraction === 1) {
      p.grounded = true;
      landing = undefined;
    }
  }

  function control(p: Player, right: number, forward: number, distance: number, jump: boolean, dt: number) {
    if (dt <= 0) return;
    const scale = Math.max(1, Math.hypot(right, forward));
    const cos = Math.cos(p.yaw), sin = Math.sin(p.yaw);
    const intent = {x: (right * cos - forward * sin) / scale, z: (-right * sin - forward * cos) / scale};
    const strength = Math.hypot(intent.x, intent.z);

    if (p.grounded && jump && forward / scale >= .6) {
      const target = ledge(p, intent.x / strength, intent.z / strength);
      if (target) {
        cancel();
        landing = target;
      }
    }
    if (landing) {
      if (canClimb(p, landing)) return climb(p, landing, dt);
      cancel();
    }

    const grounded = p.grounded;
    const takeoff = (jump || buffered > 0) && (grounded || grace > 0);
    buffered = takeoff ? 0 : jump ? 6 : Math.max(0, buffered - 1);
    const speed = distance / dt;
    // 地面全速起步 100 ms，松开后最多四个固定步刹停；空中只有限度地修正惯性。
    const steering = strength > 0;
    // 地面换向立即消除与输入相反的速度，保留沿墙滑动的切向分量。
    const along = vx * intent.x + vz * intent.z;
    if (grounded && !takeoff && along < 0) {
      const reverse = along / (strength * strength);
      vx -= reverse * intent.x;
      vz -= reverse * intent.z;
    }
    if (steering) brake = Math.max(speed, Math.hypot(vx, vz)) * 15;
    const rate = grounded ? (steering ? speed * 10 : brake) : (steering ? 10 : 2.5);
    // 贴墙时只保留少量向内试探，给沿墙的方向保留加速度。
    const inward = Math.max(0, (intent.x * nx + intent.z * nz) * speed - rate * dt * .5);
    const ax = intent.x * speed - nx * inward - vx, az = intent.z * speed - nz * inward - vz;
    const amount = Math.min(1, rate * dt / Math.max(1e-9, Math.hypot(ax, az)));
    vx += ax * amount;
    vz += az * amount;

    const x = p.x, z = p.z;
    if (step(p, vx * dt, vz * dt, takeoff, dt, intent) === 'escape') return cancel();
    // 撞墙不能积攒朝墙速度，否则离开墙角会突然横移。
    const mx = (p.x - x) / dt, mz = (p.z - z) / dt;
    const blocked = Math.hypot(vx - mx, vz - mz);
    nx = blocked > 1e-6 ? (vx - mx) / blocked : 0;
    nz = blocked > 1e-6 ? (vz - mz) / blocked : 0;
    vx = mx;
    vz = mz;
    grace = p.grounded || takeoff ? 0 : grounded ? 5 : Math.max(0, grace - 1);
  }
  return {control, cancel};
}
