import { inStreet } from '../gameplay/walk.ts';

export type SaveSnapshot = {
  version: 1;
  scene: 'orchard-1';
  player: { x: number; y: number; z: number; yaw: number; pitch: number };
  damage: { id: string; amount: number; point: [number, number, number] }[];
  sign: {
    detached: boolean; held: boolean; sleeping: boolean;
    x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number;
  };
};

const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const within = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

export function validateSnapshot(value: unknown, validPart: (id: string) => boolean): value is SaveSnapshot {
  if (!record(value) || value.version !== 1 || value.scene !== 'orchard-1') return false;
  const { player: p, damage, sign: s } = value;
  if (!record(p) || !within(p.x, -42, 42) || !within(p.z, -42, 42) || !within(p.y, -.1, 12) ||
      !within(p.pitch, -Math.PI / 2, Math.PI / 2) || !Number.isFinite(p.yaw)) return false;
  if (!Array.isArray(damage) || damage.length > 10000) return false;
  const seen = new Set<string>();
  for (const d of damage) {
    if (!record(d) || typeof d.id !== 'string' || seen.has(d.id) || !validPart(d.id) ||
        !within(d.amount, Number.MIN_VALUE, 6) || !Array.isArray(d.point) || d.point.length !== 3 ||
        !within(d.point[0], -100, 100) || !within(d.point[1], -5, 100) || !within(d.point[2], -100, 100)) return false;
    seen.add(d.id);
  }
  if (!record(s) || typeof s.detached !== 'boolean' || s.held !== false || s.sleeping !== true ||
      !within(s.x, -45, 45) || !within(s.y, -.1, 12) || !within(s.z, -45, 45) ||
      !within(s.qx, -1, 1) || !within(s.qy, -1, 1) || !within(s.qz, -1, 1) || !within(s.qw, -1, 1)) return false;
  if (!s.detached) return Math.abs(s.x + 8.02) < .001 && Math.abs(s.y - 4.5) < .001 && Math.abs(s.z - 6.77) < .001 &&
    s.qx === 0 && s.qy === 0 && s.qz === 0 && s.qw === 1;
  const inApartment = s.x >= -22.65 && s.x <= -7.65 && s.z >= 7.7 && s.z <= 19.7;
  return (inStreet(s.x, s.z) || inApartment) && Math.abs(Math.hypot(s.qx, s.qy, s.qz, s.qw) - 1) < .001;
}
