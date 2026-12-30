import {interiorPart} from '../interior/identity.ts';
import { Box3, Quaternion, Vector3 } from 'three/webgpu';
import archive from '../../../data/nyc/archive.json' with {type:'json'};
import source from '../city/orchard.json' with {type:'json'};
import { inStreet, prepare, streetArea } from '../gameplay/walk.ts';
import { playerRadius } from '../world/surfaces.ts';
import { isSample, type StreetScene } from '../city/types.ts';
import type { Cut } from '../destruction/fracture.ts';
import type { MaterialState } from '../destruction/materialRules.ts';
import { assemblyId, bedrock } from '../destruction/assemblies.ts';
import { groundPart } from '../destruction/structure.ts';

type Pose = { x: number; y: number; z: number; qx: number; qy: number; qz: number; qw: number };

export type DebrisSave = Pose & {
  level: number;
  age?: number;
  damped?: true;
  material?: MaterialState;
  boxes: {id: string; x: number; y: number; z: number; width: number; height: number; depth: number}[];
};

export type SaveSnapshot = {
  version: 3;
  scene: StreetScene | 'workshop';
  model?: string;
  player: { x: number; y: number; z: number; yaw: number; pitch: number };
  damage: { id: string; amount: number; point: [number, number, number] }[];
  cuts: (Cut & {id: string})[];
  failed: number[];
  retained?: {id:string;boxes:{x:number;y:number;z:number;width:number;height:number;depth:number}[]}[];
  stress: number[];
  rubble: DebrisSave[];
  materialStates?: {id:string; state:MaterialState}[];
  sign: Pose & {detached: boolean; held: boolean; sleeping: boolean};
};

const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const within = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
function validMaterialState(value: unknown): value is MaterialState {
  if (!record(value) || typeof value.response !== 'string' || !Array.isArray(value.brokenBonds) ||
      !Array.isArray(value.rebar)) return false;
  if (!value.brokenBonds.every(id => typeof id === 'string' && id.length < 256)) return false;
  if (!value.rebar.every(bar => record(bar) && typeof bar.id === 'string' &&
      (bar.axis === 'x' || bar.axis === 'y' || bar.axis === 'z') &&
      typeof bar.exposed === 'boolean' && typeof bar.broken === 'boolean')) return false;
  if (value.bend !== undefined && (!record(value.bend) ||
      typeof value.bend.yielded !== 'boolean' || typeof value.bend.broken !== 'boolean' ||
      !within(value.bend.angle,0,Math.PI/3) || !within(value.bend.pivot,-100,100) ||
      !Number.isInteger(value.bend.segments) || !within(value.bend.segments,1,2))) return false;
  return true;
}
// 实楼按本栋档案高度给屋顶周围的共振落点留两米余量，其他场景沿用原限高。
const sampleTops = new Map(archive.buildings.map(b => ['front/'+b.id, b.height.value+2]));
const sampleCeiling = Math.max(...sampleTops.values());
// 与 sampleDistrict 和 locomotion 一致：只放行当前布局已装配实楼的米制轮廓。
const interiors = archive.buildings.map(({id,pieces}) => ({
  floor:'front/'+id+'/ground/0',
  inside:prepare(source.buildings.find(b=>b.id===pieces[0].key)!),
}));
function localBounds(id:string, box: Record<string,unknown>, layout:StreetScene, debris?:Record<string,unknown>) {
  const owner = interiorPart(id) ? 'front/'+id.split('/')[1] : id.startsWith('front/') ? assemblyId(id) : undefined;
  const top = isSample(layout) && owner ? sampleTops.get(owner) ?? 16 : 16;
  // 混合残骸的每个来源都须允许该高度，不能借一片高楼材料绕过限制。
  if (debris && !within(debris.y,-2,Math.max(32,top))) return false;
  // 街边整根装饰条的另一端可伸出可步行区。
  const limit = streetArea(layout).limit + (id.startsWith('front/') ? 13 : 3);
  return within(box.x,-limit,limit) && within(box.y,-1,top) && within(box.z,-limit,limit);
}

function rotation(v: Record<string, unknown>) {
  return within(v.qx, -1, 1) && within(v.qy, -1, 1) && within(v.qz, -1, 1) && within(v.qw, -1, 1) &&
    Math.abs(Math.hypot(v.qx, v.qy, v.qz, v.qw) - 1) < .001;
}

function center(boxes: DebrisSave['boxes']) {
  const bounds = new Box3(), point = new Vector3();
  for (const b of boxes) {
    bounds.expandByPoint(point.set(b.x-b.width/2, b.y-b.height/2, b.z-b.depth/2));
    bounds.expandByPoint(point.set(b.x+b.width/2, b.y+b.height/2, b.z+b.depth/2));
  }
  return bounds.getCenter(point);
}

export function readSnapshot(value: unknown, validPart: (id: string) => boolean, model?: string,
                             layout:StreetScene='orchard-1'): SaveSnapshot | undefined {
  if (validateSnapshot(value, validPart, model, layout)) return value;
  if (layout !== 'orchard-1') return;
  // 仅街区旧档允许已移除的玻璃板和水塔重复支架。先校验完整记录，不能通过迁移掩盖坏档。
  const retired = new Set(['shell/canopy','decor/301']);
  if (model !== undefined || !validateSnapshot(value, id => retired.has(id) || validPart(id))) return;
  const keep = (part: {id:string}) => !retired.has(part.id);
  const rubble: DebrisSave[] = [];
  for (const r of value.rubble) {
    const boxes = r.boxes.filter(keep);
    if (!boxes.length) continue;
    if (boxes.length === r.boxes.length) rubble.push(r);
    else {
      // 混合残骸存的是外包盒中心，删掉一部分后补偿中心偏移，保持其余材料的世界坐标。
      const shift = center(boxes).sub(center(r.boxes)).applyQuaternion(new Quaternion(r.qx,r.qy,r.qz,r.qw));
      rubble.push({...r, boxes, x:r.x+shift.x, y:r.y+shift.y, z:r.z+shift.z});
    }
  }
  const migrated = {...value, damage:value.damage.filter(keep), cuts:value.cuts.filter(keep), rubble};
  if (value.retained) migrated.retained = value.retained.filter(keep);
  return validateSnapshot(migrated, validPart) ? migrated : undefined;
}

export function validateSnapshot(value: unknown, validPart: (id: string) => boolean, model?:string,
                                 layout:StreetScene='orchard-1'): value is SaveSnapshot {
  const sample = isSample(layout);
  if (!record(value) || value.version !== 3 || value.scene !== (model ? 'workshop' : layout) ||
      value.model !== model || (model && sample) || (!sample && layout!=='orchard-1')) return false;
  const {limit} = streetArea(layout);
  const { player: p, damage, cuts, failed, stress, rubble, sign: s, retained } = value;
  if (!record(p) || !within(p.x, -limit, limit) || !within(p.z, -limit, limit) ||
      !within(p.y, bedrock-.01, sample ? sampleCeiling : 12) ||
      !within(p.pitch, -Math.PI / 2, Math.PI / 2) || !Number.isFinite(p.yaw)) return false;
  const {x,z} = p;
  if (sample && !inStreet(x,z,layout) &&
      !interiors.some(({floor,inside})=>inside(x,z,playerRadius) && validPart(floor))) return false;
  if (!Array.isArray(damage) || damage.length > 10000) return false;
  const seen = new Set<string>();
  for (const d of damage) {
    if (!record(d) || typeof d.id !== 'string' || seen.has(d.id) || !validPart(d.id) ||
        !within(d.amount, Number.MIN_VALUE, 6) || !Array.isArray(d.point) || d.point.length !== 3 ||
        !within(d.point[0], -100, 100) || !within(d.point[1], -5, 100) || !within(d.point[2], -100, 100)) return false;
    seen.add(d.id);
  }
  if (!Array.isArray(cuts) || cuts.length > 10000) return false;
  for (const c of cuts) {
    if (!record(c) || typeof c.id !== 'string' || !validPart(c.id) || !within(c.radius, Number.MIN_VALUE, 8) ||
        !localBounds(c.id,c,layout)) return false;
    if (c.released !== undefined && c.released !== true) return false;
    if (c.single !== undefined && (c.single !== true || c.depth === undefined)) return false;
    if (c.slice !== undefined && (!c.single || !Number.isSafeInteger(c.slice) || Number(c.slice)<0)) return false;
    if (c.thin !== undefined && (c.thin !== true || c.depth === undefined || !groundPart({id:c.id}))) return false;
    if (c.axis !== undefined || c.depth !== undefined) {
      if (!within(c.depth,.001,8) || (c.axis !== 'x' && c.axis !== 'y' && c.axis !== 'z')) return false;
    }
  }
  if (!Array.isArray(failed) || failed.length > 24 || new Set(failed).size !== failed.length ||
      !Array.isArray(stress) || stress.length !== 24) return false;
  for (const zone of failed) if (!Number.isInteger(zone) || !within(zone, 0, 23)) return false;
  for (const load of stress) if (!within(load, 0, 100)) return false;
  if (isSample(layout) && (failed.length || stress.some(load=>load!==0))) return false;
  if (!Array.isArray(rubble) || rubble.length > 1024) return false;
  let count = 0;
  if (retained !== undefined) {
    if (!Array.isArray(retained) || retained.length > 10000) return false;
    const ids = new Set<string>();
    for (const entry of retained) {
      if (!record(entry) || typeof entry.id!=='string' || !validPart(entry.id) ||
          ids.has(entry.id) || !Array.isArray(entry.boxes)) return false;
      ids.add(entry.id);
      count+=entry.boxes.length;
      if (count>12000) return false;
      for (const b of entry.boxes) {
        if (!record(b) || !localBounds(entry.id,b,layout) ||
            !within(b.width,Number.MIN_VALUE,20) || !within(b.height,Number.MIN_VALUE,20) ||
            !within(b.depth,Number.MIN_VALUE,20)) return false;
      }
    }
  }
  for (const r of rubble) {
    if (!record(r) || !Number.isInteger(r.level) || !within(r.level, 0, sample ? 5 : 4) || !rotation(r) ||
        !within(r.x, -100, 100) || !within(r.z, -100, 100) ||
        !Array.isArray(r.boxes) || !r.boxes.length) return false;
    if (r.age !== undefined && (!Number.isSafeInteger(r.age) || !within(r.age, 0, 120))) return false;
    if (r.damped !== undefined && (r.damped !== true || r.age !== 120)) return false;
    if (r.material !== undefined && !validMaterialState(r.material)) return false;
    count += r.boxes.length;
    if (count > 12000) return false;
    for (const b of r.boxes) {
      if (!record(b) || typeof b.id !== 'string' || !validPart(b.id) ||
          !localBounds(b.id,b,layout,r) ||
          !within(b.width, Number.MIN_VALUE, 20) || !within(b.height, Number.MIN_VALUE, 20) ||
          !within(b.depth, Number.MIN_VALUE, 20)) return false;
    }
  }
  if (value.materialStates !== undefined) {
    if (!Array.isArray(value.materialStates) || value.materialStates.length > 10000) return false;
    const ids = new Set<string>();
    for (const entry of value.materialStates) {
      if (!record(entry) || typeof entry.id !== 'string' || ids.has(entry.id) ||
          !validPart(entry.id) || !validMaterialState(entry.state)) return false;
      ids.add(entry.id);
    }
  }
  if (!record(s) || typeof s.detached !== 'boolean' || s.held !== false || s.sleeping !== true ||
      !within(s.x, -45, 45) || !within(s.y, bedrock-.01, 12) || !within(s.z, -45, 45) || !rotation(s)) return false;
  if (!s.detached) return Math.abs(s.x + 8.02) < .001 && Math.abs(s.y - 4.5) < .001 && Math.abs(s.z - 6.77) < .001 &&
    s.qx === 0 && s.qy === 0 && s.qz === 0 && s.qw === 1;
  if (isSample(layout)) return false;
  const inApartment = s.x >= -22.65 && s.x <= -7.65 && s.z >= 7.7 && s.z <= 19.7;
  return inStreet(s.x, s.z) || inApartment;
}
