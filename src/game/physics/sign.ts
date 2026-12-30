import R from '@dimforge/rapier3d-compat';
import {Vector3} from 'three/webgpu';
import { Earcut } from 'three/src/extras/Earcut.js';
import orchard from '../city/orchard.json' with { type: 'json' };
import { district } from '../city/district.ts';
import type { City, Obstacle } from '../city/types.ts';
import {isSample} from '../city/types.ts';
import { streetArea, streetHalfWidth } from '../gameplay/walk.ts';
import type { ApartmentPart } from '../world/apartment.ts';
import {assemblies, road, bedrock} from '../destruction/assemblies.ts';
import {bladePart} from '../world/blade.ts';
import {bladeMass, closingContact, type BladeMotion} from './rubble.ts';

interface Point { x: number; y: number; z: number }
export interface SignPose extends Point {
  detached: boolean;
  held: boolean;
  sleeping: boolean;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

const mounted: SignPose = {
  x: bladePart.x, y: bladePart.y, z: bladePart.z, qx: 0, qy: 0, qz: 0, qw: 1,
  detached: false, held: false, sleeping: true,
};
const still = { x: 0, y: 0, z: 0 };
type Impact = {id:string; speed:number; point:[number,number,number]};
type Contact = (a:number, b:number, id?:string, blade?:BladeMotion)=>void;
let ready: Promise<void> | undefined;

// 用与画面相同的地块和人行道边界生成静态表面；主楼只使用可移除分件。
function street(world: R.World, objects: readonly Obstacle[], parts:readonly ApartmentPart[], city: City) {
  const {limit, setbacks} = streetArea(city.layout);
  // 样本的楼体占满地块，街道行走边界不是实体墙。外圈须在最远的背墙之外。
  const sample = isSample(city.layout);
  const edge = sample ? parts.reduce((r,p)=>Math.max(r,Math.abs(p.x)+p.width/2+1,
    Math.abs(p.z)+p.depth/2+1),limit) : limit;
  const groups = assemblies(parts);
  const dug = parts.some(p=>road(p.id));
  const vertices: number[] = [], triangles: number[] = [];
  function extrude(rings: number[][][], height: number) {
    const offset = vertices.length / 3;
    const flat: number[] = [], holes: number[] = [];
    for (const ring of rings) {
      if (flat.length) holes.push(flat.length / 2);
      const first = vertices.length / 3;
      for (let i = 0; i < ring.length - 1; i++) {
        const [x, z] = ring[i];
        flat.push(x, z);
        vertices.push(x, height, z, x, 0, z);
        const a = first + i * 2, b = i === ring.length - 2 ? first : a + 2;
        triangles.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const top = Earcut.triangulate(flat, holes);
    for (let i = 0; i < top.length; i += 3) {
      triangles.push(offset + top[i] * 2, offset + top[i + 2] * 2, offset + top[i + 1] * 2);
    }
  }
  if (!dug) for (const s of city.sidewalks) extrude(s.rings, .15);
  for (const b of city.buildings) {
    if (b.id !== '120' && !groups.has('front/'+b.id) && b.rings[0].some(([x, z]) => Math.max(Math.abs(x), Math.abs(z)) < edge+6)) {
      extrude(b.rings, b.height);
    }
  }
  if (triangles.length) world.createCollider(R.ColliderDesc.trimesh(new Float32Array(vertices), new Uint32Array(triangles)));
  const half = streetHalfWidth;
  world.createCollider(R.ColliderDesc.cuboid(edge, .5, edge).setTranslation(0, (dug ? bedrock : 0)-.5, 0));
  function barrier(x0: number, x1: number, z0: number, z1: number) {
    world.createCollider(R.ColliderDesc.cuboid((x1 - x0) / 2, 40, (z1 - z0) / 2)
      .setTranslation((x0 + x1) / 2, 40, (z0 + z1) / 2));
  }
  barrier(-edge - 1, -edge, -edge, edge);
  barrier(edge, edge + 1, -edge, edge);
  barrier(-edge, edge, -edge - 1, -edge);
  barrier(-edge, edge, edge, edge + 1);
  if (!sample) {
    barrier(-edge, -half, -edge, -half);
    barrier(half, edge, -edge, -half);
  }
  const lot = city.buildings.find(b => b.id === '120')?.rings[0];
  if (lot) {
    barrier(half, edge, half, edge);
    const west = Math.min(...lot.map(p => p[0])), south = Math.max(...lot.map(p => p[1]));
    barrier(-edge, west, half, edge);
    barrier(west, -half, south, edge);
  } else if (!sample) {
    for (const side of [-1, 1]) {
      const fill = (reach: number, from: number, to: number) =>
        side < 0 ? barrier(-edge,-reach,from,to) : barrier(reach,edge,from,to);
      let start = half;
      for (const bay of setbacks) if (bay.side === side) {
        fill(half,start,bay.from);
        fill(bay.reach,bay.from,bay.to);
        start = bay.to;
      }
      fill(half,start,edge);
    }
  }
  for (const o of objects) {
    if (groups.has('prop/'+o.id)) continue;
    const h = o.id.startsWith('car:') ? 1.6 : o.id === 'hydrant' ? .9 : o.id === 'mailbox' ? 1.28 : 3;
    world.createCollider(R.ColliderDesc.cuboid(o.halfX, h / 2, o.halfZ).setTranslation(o.x, h / 2, o.z));
  }
}

function stepRigidScene(world:R.World, events:R.EventQueue) {
  // Rapier 0.21 的 World.step 还会全量扫描撕裂产生或移除的对象。
  // 纯刚体场景的增删均通过 World 完成，仍使用相同的管线、CCD 和事件队列。
  const {softBodies,impulseJoints,multibodyJoints} = world;
  if (softBodies.len() || impulseJoints.len() || multibodyJoints.len()) {
    world.step(events);
    return;
  }
  world.physicsPipeline.step(world.gravity, world.integrationParameters, world.islands,
    world.broadPhase, world.narrowPhase, world.bodies, world.colliders, softBodies,
    impulseJoints, multibodyJoints, world.ccdSolver, events);
}

export async function createSignPhysics(parts: readonly ApartmentPart[], objects: readonly Obstacle[], limit?:number, city?:City,
                                        streamFixed=false) {
  await (ready ??= R.init());
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const floor = !limit && parts.some(p=>road(p.id)) ? bedrock : 0;
  world.timestep = 1 / 60;
  world.numSolverIterations = 10;
  if (limit) {
    world.createCollider(R.ColliderDesc.cuboid(limit,.5,limit).setTranslation(0,-.5,0));
    for (const side of [-1,1]) {
      world.createCollider(R.ColliderDesc.cuboid(.2,12,limit).setTranslation(side*(limit+.2),12,0));
      world.createCollider(R.ColliderDesc.cuboid(limit,12,.2).setTranslation(0,12,side*(limit+.2)));
    }
  } else street(world, objects, parts, city ?? district(orchard));
  const colliders = new Map<string, R.Collider[]>();
  const installed = new Map<string, readonly ApartmentPart[]>();
  const surfaces = new Map<number, ApartmentPart>();
  function replace(id: string, boxes: readonly ApartmentPart[]) {
    // 重开一次不必重建上千个未受损的门窗、家具和装饰碰撞体。
    const prior = installed.get(id);
    if (prior && boxes.length === prior.length && boxes.every((p,i)=>p===prior[i])) return;
    installed.set(id,boxes);
    // 相同位置和尺寸的盒可保留接触缓存，避免一次精凿唤醒整面墙的邻居。
    const previous = colliders.get(id) ?? [];
    const key = (p:ApartmentPart)=>[p.x,p.y,p.z,p.width,p.height,p.depth].join(',');
    const reuse = new Map<string,R.Collider>();
    if (boxes.length && prior) previous.forEach((c,i)=>reuse.set(key(prior[i]),c));
    const kept = new Set<R.Collider>();
    colliders.set(id, boxes.map(p => {
      const signature = reuse.size ? key(p) : '';
      const existing = reuse.get(signature);
      if (existing) {
        kept.add(existing);
        reuse.delete(signature);
      }
      const collider = existing ?? world.createCollider(R.ColliderDesc.cuboid(p.width / 2, p.height / 2, p.depth / 2)
        .setTranslation(p.x, p.y, p.z).setFriction(.6));
      surfaces.set(collider.handle, p);
      return collider;
    }));
    for (const collider of previous) if (!kept.has(collider)) {
      surfaces.delete(collider.handle);
      world.removeCollider(collider, true);
    }
  }
  // 实楼只在动态物体接近时首次安装整列固定盒。已安装的盒保留接触与支撑引用。
  const pending = new Map<string,number[]>();
  const cell = (n:number)=>Math.floor(n/4);
  for (const [index,p] of parts.entries()) {
    if (!streamFixed) {
      replace(p.id,[p]);
      continue;
    }
    for (let x=cell(p.x-p.width/2); x<=cell(p.x+p.width/2); x++)
      for (let z=cell(p.z-p.depth/2); z<=cell(p.z+p.depth/2); z++) {
        const key=x+','+z;
        let column=pending.get(key);
        if (!column) pending.set(key,column=[]);
        column.push(index);
      }
  }
  function prepare(center:Point,velocity:Point,radius:number) {
    if (!pending.size) return;
    const pad=radius+1;
    let indices:number[]|undefined;
    const dx=velocity.x*world.timestep, dz=velocity.z*world.timestep;
    for (let x=cell(center.x+Math.min(0,dx)-pad); x<=cell(center.x+Math.max(0,dx)+pad); x++)
      for (let z=cell(center.z+Math.min(0,dz)-pad); z<=cell(center.z+Math.max(0,dz)+pad); z++) {
        const key=x+','+z, column=pending.get(key);
        if (!column) continue;
        pending.delete(key);
        (indices??=[]).push(...column);
      }
    // 按蓝图顺序安装。先前的拆除和局部破口不能被初始盒覆盖。
    if (indices) for (const index of indices.sort((a,b)=>a-b)) {
      const p=parts[index];
      if (!installed.has(p.id)) replace(p.id,[p]);
    }
  }
  let body: R.RigidBody | undefined;
  let held = false;
  let anchor: SignPose | undefined, quiet = 0;
  const events = new R.EventQueue(true);
  const motion:BladeMotion = {handle:0, mass:bladeMass, com:new Vector3(), velocity:new Vector3(), spin:new Vector3(),
    radiusSq:(bladePart.width**2+bladePart.height**2+bladePart.depth**2)/4};

  function spawn(p: SignPose) {
    const desc = R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z)
      .setRotation({ x: p.qx, y: p.qy, z: p.qz, w: p.qw }).setCcdEnabled(true)
      .setLinearDamping(.14).setAngularDamping(.8);
    const sign = world.createRigidBody(desc);
    world.createCollider(R.ColliderDesc.cuboid(bladePart.width/2,bladePart.height/2,bladePart.depth/2).setMass(bladeMass).setFriction(.6)
      .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), sign);
    return sign;
  }

  function snapshot(): SignPose {
    if (!body) return { ...mounted };
    const p = body.translation(), q = body.rotation();
    return { detached: true, held, sleeping: !held && body.isSleeping(),
      x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w };
  }

  function step(target?: Point, moving = false, onContact?:Contact, meter?:{starts:number; solveMs:number}): Impact[] {
    if (!moving && (!body || (!held && body.isSleeping()))) return [];
    const sign = body;
    if (held && sign) {
      const p = sign.translation();
      const dx = (target?.x ?? p.x) - p.x, dy = (target?.y ?? p.y) - p.y, dz = (target?.z ?? p.z) - p.z;
      const rate = Math.min(18, 7 / Math.max(.001, Math.hypot(dx, dy, dz)));
      sign.setLinvel({ x: dx * rate, y: dy * rate, z: dz * rate }, true);
    }
    const blade = sign?.collider(0);
    if (sign && blade) {
      motion.handle = blade.handle;
      motion.com.copy(sign.worldCom());
      motion.velocity.copy(sign.linvel());
      motion.spin.copy(sign.angvel());
      prepare(motion.com,motion.velocity,Math.sqrt(motion.radiusSq));
    }
    const start = meter ? performance.now() : 0;
    stepRigidScene(world,events);
    if (meter) meter.solveMs = performance.now() - start;
    const hits = new Map<string,Impact>();
    if (sign && sign.translation().y < floor) {
      // 挤在大块楼板和街面间时，连续碰撞也可能被解算器压穿地面。
      const {x,z} = sign.translation(), q=sign.rotation(), v=sign.linvel();
      const height = .115*Math.abs(2*(q.x*q.y+q.w*q.z)) + .98*Math.abs(1-2*(q.x*q.x+q.z*q.z)) +
        .56*Math.abs(2*(q.y*q.z-q.w*q.x));
      sign.setTranslation({x,y:floor+height,z},true);
      sign.setLinvel({x:v.x,y:Math.max(0,v.y),z:v.z},true);
      anchor=undefined;
    }
    // 薄板斜搭在路缘三角面时可能持续微振。连续半秒位置和方向都稳定才允许休眠。
    if (sign && !held) {
      const p = snapshot();
      if (!anchor || Math.hypot(p.x - anchor.x, p.y - anchor.y, p.z - anchor.z) > .018 ||
          Math.abs(p.qx * anchor.qx + p.qy * anchor.qy + p.qz * anchor.qz + p.qw * anchor.qw) < .9998) {
        anchor = p;
        quiet = 0;
      } else if (++quiet >= 30) sign.sleep();
    }
    events.drainCollisionEvents((a, b, started) => {
      if (!started) return;
      if (meter) meter.starts++;
      if (!blade || (a !== blade.handle && b !== blade.handle)) {
        onContact?.(a,b,surfaces.get(a)?.id ?? surfaces.get(b)?.id);
        return;
      }
      if (held) return;
      const other = a === blade.handle ? b : a;
      const part = surfaces.get(other);
      if (!part) {
        onContact?.(a,b,undefined,motion);
        return;
      }
      const hit = closingContact(world,blade,world.getCollider(other),motion);
      if (!hit || hit.speed < 2 || hit.speed <= (hits.get(part.id)?.speed ?? 0)) return;
      // CCD 的求解点可略偏离表面。只投回实际被撞的剩余盒，不跨过旧缺口。
      const clamp = (v:number,c:number,d:number)=>Math.max(c-d/2,Math.min(c+d/2,v));
      const {x,y,z} = hit.point;
      hits.set(part.id,{id:part.id,speed:hit.speed,point:[clamp(x,part.x,part.width),
        clamp(y,part.y,part.height),clamp(z,part.z,part.depth)]});
    });
    return [...hits.values()];
  }

  return {
    snapshot, step, world, replace, prepare:streamFixed ? prepare : undefined,
    fixedId:(handle:number)=>surfaces.get(handle)?.id,
    takeBlade() {
      const velocity = body?.linvel() ?? still, spin = body?.angvel() ?? still;
      if (body) world.removeRigidBody(body);
      body = anchor = undefined;
      held = false;
      return {velocity,spin};
    },
    grab() {
      anchor = undefined;
      body ??= spawn(mounted);
      held = true;
      body.setGravityScale(0, true);
      body.setLinvel(still, true);
      body.setAngvel(still, true);
      body.lockRotations(true, true);
    },
    release(velocity: Point) {
      if (!body || !held) return;
      held = false;
      body.lockRotations(false, true);
      body.setGravityScale(1, true);
      body.setLinvel(velocity, true);
    },
    remove(id: string) {
      anchor = undefined;
      replace(id, []);
      body?.wakeUp();
    },
    restore(pose: SignPose, missing: ReadonlySet<string>, remnants?:ReadonlyMap<string,readonly ApartmentPart[]>) {
      anchor = undefined;
      if (body) world.removeRigidBody(body);
      for (const p of parts) {
        if (streamFixed && !installed.has(p.id) && !missing.has(p.id) && !remnants?.has(p.id)) continue;
        replace(p.id, missing.has(p.id) ? [] : remnants?.get(p.id) ?? [p]);
      }
      held = false;
      body = pose.detached ? spawn(pose) : undefined;
      body?.sleep();
    },
    dispose() { events.free(); world.free(); },
  };
}
