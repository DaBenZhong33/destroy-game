import R from '@dimforge/rapier3d-compat';
import {Matrix4, Quaternion, Vector3} from 'three/webgpu';
import {cast, type Point} from '../destruction/damage.ts';
import {carve, chiselCut, type Cut} from '../destruction/fracture.ts';
import {connected} from '../destruction/connectivity.ts';
import {structural} from '../destruction/structure.ts';
import type {WorldState} from '../world/state.ts';
import type {ApartmentPart as Part} from '../world/apartment.ts';
import type {DebrisSave} from '../persistence/snapshot.ts';

export interface Debris {
  boxes: Part[];
  center: Vector3;
  worldCenter: Vector3;
  radiusSq: number;
  body: R.RigidBody;
  matrix: Matrix4;
  inverse: Matrix4;
  velocity: Vector3;
  quiet: number;
  anchor: Vector3;
  facing: Quaternion;
  level: number;
  age: number;
  span: number;
}
const axes = ['x','y','z'] as const;
const size = {x:'width',y:'height',z:'depth'} as const;
const unit = new Vector3(1,1,1);
const none = new Set<string>();
const vector = (p: Point) => new Vector3(p.x,p.y,p.z);

function bounds(boxes: Part[]) {
  const min = new Vector3(Infinity, Infinity, Infinity), max = min.clone().negate();
  for (const b of boxes) for (const a of axes) {
    min[a] = Math.min(min[a], b[a] - b[size[a]] / 2);
    max[a] = Math.max(max[a], b[a] + b[size[a]] / 2);
  }
  return {center: min.clone().lerp(max,.5), extent: max.sub(min)};
}

// 断裂线沿长轴错开；每条带分给两侧，保留原缺口，不生成完整替代板。
export function cleave(boxes: Part[], level: number) {
  const {center, extent} = bounds(boxes);
  const [u,v] = [...axes].sort((a,b) => extent[b] - extent[a]);
  const pieces: Part[][] = [[],[]];
  const count = extent[v] > 1 && !level ? 4 : 2;
  const pitch = extent[v] / count;
  const seed = center.x * 13 + center.z * 17 + center.y;
  function clip(p: Part, axis: typeof u, a: number, b: number) {
    const low = Math.max(a, p[axis] - p[size[axis]] / 2);
    const high = Math.min(b, p[axis] + p[size[axis]] / 2);
    return high - low < .002 ? null : {...p, [axis]: (low + high) / 2, [size[axis]]: high - low};
  }
  for (let i = 0; i < count; i++) {
    const start = center[v] - extent[v] / 2 + i * pitch;
    const plane = center[u] + extent[u] * (.14 * Math.sin(seed + i * 1.3) + .08 * Math.cos(seed));
    for (const b of boxes) {
      const strip = clip(b, v, start, start + pitch);
      if (!strip) continue;
      const left = clip(strip, u, -Infinity, plane), right = clip(strip, u, plane, Infinity);
      if (left) pieces[0].push(left);
      if (right) pieces[1].push(right);
    }
  }
  return pieces.filter(p => p.length);
}

type Impact = (part: Part, point: [number,number,number], speed: number) => void;
type Cell = {width: number; height: number; depth: number; matrix?: Matrix4};
type Strike = {id: string; point: [number,number,number]; speed: number; mass: number};
const minSpeed = 2.65;
export function createRubble(world: WorldState, physics: R.World, impact: Impact) {
  const {debris} = world;
  const owners = new Map<number, Debris>();
  const contacts = new Map<Debris, {point: Vector3; speed: number}>();
  const strikes = new Map<string, Strike>();
  let held: Debris | undefined;
  const stats = {impacts: 0, splits: 0, airborne: 0};
  const origin = new Vector3(), direction = new Vector3(), rotation = new Quaternion();
  const ray = new Vector3(), delta = new Vector3();
  const parts = new Map(world.blueprint.parts.map(p => [p.id,p]));

  function sync(d: Debris) {
    const q = d.body.rotation();
    rotation.set(q.x,q.y,q.z,q.w).normalize();
    d.worldCenter.copy(d.body.translation());
    d.matrix.compose(d.worldCenter, rotation, unit);
    d.matrix.setPosition(origin.copy(d.worldCenter).sub(direction.copy(d.center).applyQuaternion(rotation)));
    d.inverse.copy(d.matrix).invert();
  }

  function spawn(boxes: Part[], level: number, velocity: Point, spin: Point, transform?: Matrix4, saved?: DebrisSave) {
    const {center, extent} = bounds(boxes);
    const position = center.clone(), q = new Quaternion();
    if (transform) {
      position.applyMatrix4(transform);
      q.setFromRotationMatrix(transform);
    }
    if (saved) {
      position.copy(saved);
      q.set(saved.qx,saved.qy,saved.qz,saved.qw);
    }
    const body = physics.createRigidBody(R.RigidBodyDesc.dynamic()
      .setTranslation(position.x,position.y,position.z).setRotation(q)
      .setLinearDamping(.32).setAngularDamping(.84).setSoftCcdPrediction(.12));
    const d: Debris = {boxes, body, level, center, matrix: new Matrix4(), inverse: new Matrix4(),
      worldCenter: position, radiusSq: extent.lengthSq() * .25 + 1e-9,
      velocity: vector(velocity), span: Math.max(extent.x,extent.y,extent.z), quiet: 0, age: 0,
      anchor:position.clone(),facing:q.clone()};
    for (const b of boxes) {
      const c = physics.createCollider(R.ColliderDesc.cuboid(b.width*.493,b.height*.493,b.depth*.493)
        .setTranslation(b.x-center.x,b.y-center.y,b.z-center.z)
        .setFriction(.65).setMass(Math.max(.6,b.width*b.height*b.depth*(structural(b) ? 320 : 105)))
        .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS),body);
      owners.set(c.handle, d);
    }
    body.setLinvel(velocity,true);
    body.setAngvel(spin,true);
    if (saved) freeze(d);
    debris.add(d);
    sync(d);
    return d;
  }
  function freeze(d: Debris) {
    d.body.setBodyType(R.RigidBodyType.Fixed,false);
    d.velocity.setScalar(0);
    d.body.sleep();
  }
  function wakeAround(piece: Debris) {
    const center = vector(piece.body.translation());
    for (const d of debris) {
      if (center.distanceTo(d.body.translation()) > (piece.span+d.span)*.8+.4) continue;
      d.quiet = 0;
      d.body.setBodyType(R.RigidBodyType.Dynamic,true);
      d.body.wakeUp();
    }
  }
  function remove(d: Debris) {
    if (d === held) held = undefined;
    for (let i = 0; i < d.body.numColliders(); i++) owners.delete(d.body.collider(i).handle);
    physics.removeRigidBody(d.body);
    debris.delete(d);
  }
  function split(d: Debris) {
    const children = structural(d.boxes[0]) && d.span > .64 && d.level < 4 && debris.size < 490
      ? cleave(d.boxes,d.level) : [];
    if (children.length !== 2) return false;
    const v = vector(d.body.linvel()), w = vector(d.body.angvel());
    remove(d);
    for (const [i, boxes] of children.entries()) {
      const side = i ? 1 : -1;
      spawn(boxes,d.level+1,{x:v.x+.81*side,y:v.y+.62,z:v.z-.59*side},
        {x:w.x+.88*side,y:w.y,z:w.z-1.16*side},d.matrix);
    }
    return true;
  }

  function hit(from: Vector3, dir: Vector3, range: number) {
    let nearest: Debris | undefined;
    ray.copy(dir).normalize();
    for (const d of debris) {
      // 取有限射线到包围球心的最近点，球半径用半对角线，保留斜向角点命中。
      delta.subVectors(d.worldCenter,from);
      const along = Math.max(0,Math.min(range,delta.dot(ray)));
      if (delta.addScaledVector(ray,-along).lengthSq() > d.radiusSq) continue;
      origin.copy(from).applyMatrix4(d.inverse);
      direction.copy(ray).transformDirection(d.inverse);
      const result = cast(d.boxes,none,origin,direction,range);
      if (result) {
        nearest = d;
        range = result.distance;
      }
    }
    if (nearest) return {piece: nearest, distance: range, point: from.clone().addScaledVector(ray,range)};
  }
  function chisel({piece: d, point}: NonNullable<ReturnType<typeof hit>>, dir: Vector3, area: boolean,
                  emit: (part: Part, cut: Cut, x: number, y: number, z: number, cell: Cell) => void) {
    const original = parts.get(d.boxes[0].id)!;
    if (!structural(original) || d.level === 4) {
      wakeAround(d);
      remove(d);
      return;
    }
    // 碰撞劈开的残块仍在原件局部坐标上切割；变换仅用于投射工具和散块。
    const local = point.clone().applyMatrix4(d.inverse);
    const cut = area ? {x:local.x,y:local.y,z:local.z,radius:1.16}
      : chiselCut(original, local, dir.clone().transformDirection(d.inverse));
    const worldCut = {...cut, x:point.x,y:point.y,z:point.z};
    const chip = new Vector3();
    let changed = false;
    const boxes = carve(original,[cut],.1,(x,y,z,cell) => {
      changed = true;
      chip.set(x,y,z).applyMatrix4(d.matrix);
      emit(original,worldCut,chip.x,chip.y,chip.z,{...cell,matrix:d.matrix});
    },d.boxes);
    if (!changed) return;

    wakeAround(d);
    const v = vector(d.body.linvel()), w = vector(d.body.angvel()), center = vector(d.body.worldCom());
    remove(d);
    for (const group of connected(boxes)) {
      const child = spawn(group,d.level,v,w,d.matrix);
      // 质心改变时保留原来绕质心转动产生的速度。
      const velocity = w.clone().cross(vector(child.body.worldCom()).sub(center)).add(v);
      child.body.setLinvel(velocity,true);
    }
  }
  function before(target?: Vector3) {
    let active = false;
    for (const d of debris) {
      if (d.body.isFixed() || d.body.isSleeping()) { d.velocity.setScalar(0); continue; }
      active = true;
      if (d === held && target) {
        const v = target.clone().sub(d.body.translation()).multiplyScalar(12).clampLength(0,8);
        d.body.setLinvel(v,true);
        d.body.setAngvel({x:0,y:0,z:0},true);
      }
      d.velocity.copy(d.body.linvel());
    }
    return active;
  }
  function contact(a: number, b: number, id?: string) {
    const first = owners.get(a), second = owners.get(b);
    const left = first && first !== held && first.age > 4 ? first : undefined;
    const right = second && second !== held && second.age > 4 ? second : undefined;
    if (!left && !right) return;
    // 法向分速度至多等于相对速度，低速接触不必跨 WASM 查询接触流形。
    const speedSq = first && second ? first.velocity.distanceToSquared(second.velocity)
      : (left ?? right)!.velocity.lengthSq();
    if (speedSq < minSpeed * minSpeed) return;
    const ca = physics.getCollider(a), cb = physics.getCollider(b);
    if (!ca || !cb) return;
    physics.contactPair(ca, cb, manifold => {
      if (!manifold.numSolverContacts()) return;
      const n = manifold.normal();
      const speed = Math.abs((first?.velocity.dot(n) ?? 0) - (second?.velocity.dot(n) ?? 0));
      if (speed < minSpeed) return;
      const point = vector(manifold.solverContactPoint(0)!);
      for (const d of [left,right]) if (d && (contacts.get(d)?.speed ?? 0) < speed) {
        contacts.set(d,{point,speed});
      }
      // 同一固定构件可能有多个碰撞盒，每步只上报法向动能最大的一次。
      if (id && (!first || !second)) {
        const mass = (left ?? right)!.body.mass();
        const old = strikes.get(id);
        if (!old || mass * speed ** 2 > old.mass * old.speed ** 2) {
          strikes.set(id,{id,point:[point.x,point.y,point.z],speed,mass});
        }
      }
    });
  }
  function after() {
    const airborne: Debris[] = [];
    for (const d of debris) {
      d.age++;
      if (d.body.isFixed()) continue;
      sync(d);
      if (d === held || d.body.isSleeping()) continue;
      const v = d.body.linvel(), w = d.body.angvel();
      // 压在大板间的细杆受离散接触挤压时，限制求解器注入的反弹能量。
      if (v.y > 2.5 || Math.hypot(v.x,v.z) > 7) {
        d.body.setLinvel(vector(v).setY(Math.min(2.5,v.y)).clampLength(0,7),true);
      }
      if (Math.hypot(w.x,w.y,w.z)>6) d.body.setAngvel(vector(w).clampLength(0,6),true);
      if (d.age === 120) {
        d.body.setAngularDamping(3);
        d.body.setLinearDamping(1.5);
      }
      const pos = d.worldCenter;
      if (d.anchor.distanceTo(pos) > .055 || Math.abs(d.facing.dot(rotation)) < .999) {
        d.anchor.copy(pos);
        d.facing.copy(rotation);
        d.quiet = 0;
      } else if (++d.quiet >= 42) freeze(d);
      if (!d.level && d.span > 3 && d.age > 12 && pos.y > 2.4 &&
          v.y < -1.65 && Math.hypot(w.x,w.z) > .91) airborne.push(d);
    }
    for (const [d,{point,speed}] of contacts) {
      stats.impacts++;
      impact(d.boxes[0],[point.x,point.y,point.z],speed);
      if (d.level < 2 && d.span > 1.45 && speed > 4.2 + d.level * 2.3 && split(d)) stats.splits++;
    }
    contacts.clear();
    for (const d of airborne) if (debris.has(d) && split(d)) stats.airborne++;
    const hits = [...strikes.values()];
    strikes.clear();
    return hits;
  }

  function save(): DebrisSave[] {
    return Array.from(debris, d => {
      const {x,y,z} = d.body.translation(), q = d.body.rotation();
      return {x,y,z,qx:q.x,qy:q.y,qz:q.z,qw:q.w,level:d.level,
        boxes:d.boxes.map(({id,x,y,z,width,height,depth}) => ({id,x,y,z,width,height,depth}))};
    });
  }
  function reset(saved: DebrisSave[] = []) {
    for (const d of debris) remove(d);
    contacts.clear();
    strikes.clear();
    stats.impacts = stats.splits = stats.airborne = 0;
    const zero = new Vector3();
    for (const r of saved) spawn(r.boxes.map(b => ({...parts.get(b.id)!,...b})),r.level,zero,zero,undefined,r);
  }
  return { spawn, hit, chisel, before, contact, after, save, reset, stats,
    get held() {return !!held;},
    grab(d: Debris) {
      held = d;
      wakeAround(d);
      d.body.setGravityScale(0,true);
    },
    release() {
      held?.body.setGravityScale(1,true);
      held = undefined;
    },
    stable() {
      if (held) return false;
      for (const d of debris) if (!d.body.isFixed() && !d.body.isSleeping()) return false;
      return true;
    },
  };
}
