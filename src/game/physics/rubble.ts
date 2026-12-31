import R from '@dimforge/rapier3d-compat';
import {grounding,supportNormal,supportQuery} from './grounding.ts';
import {Box3, Matrix4, Quaternion, Vector3} from 'three/webgpu';
import {cast, type Point} from '../destruction/damage.ts';
import {areaCut, carve, chiselCut, retune, type Cut} from '../destruction/fracture.ts';
import {connected,cutGroups} from '../destruction/connectivity.ts';
import {beginCut} from '../destruction/cutRecord.ts';
import {structural} from '../destruction/structure.ts';
import {bearingMember} from '../city/structureRecord.ts';
import {assemblyId, clusters, roadside} from '../destruction/assemblies.ts';
import {materials} from '../engine/materials.ts';
import {sourceSlice} from '../world/awning.ts';
import {bladePart} from '../world/blade.ts';
import {bendBoxes, childMaterialState, createMaterialState, fractureByMaterial, materialImpact, materialRule, type MaterialState} from '../destruction/materialRules.ts';
import type {WorldState} from '../world/state.ts';
import type {ApartmentPart as Part} from '../world/apartment.ts';

export type DebrisState = {
  x:number; y:number; z:number; qx:number; qy:number; qz:number; qw:number;
  level:number; age?:number; damped?:boolean; material?:MaterialState;
  boxes:{id:string;x:number;y:number;z:number;width:number;height:number;depth:number}[];
};

export interface Debris {
  serial: number;
  boxes: Part[];
  center: Vector3;
  worldCenter: Vector3;
  radiusSq: number;
  extent: Vector3;
  mass: number;
  spin: Vector3;
  com: Vector3;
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
  material: MaterialState;
  colliders: {box: Part; collider: R.Collider}[];
  reporting: boolean;
  materialRevision: number;
}
const axes = ['x','y','z'] as const;
const size = {x:'width',y:'height',z:'depth'} as const;
const unit = new Vector3(1,1,1);
const none = new Set<string>();
const vector = (p: Point) => new Vector3(p.x,p.y,p.z);
export const bladeMass = 18;
const bladeDensity = bladeMass / (bladePart.width * bladePart.height * bladePart.depth);
type Motion = Pick<Debris,'velocity'|'spin'|'com'|'mass'|'radiusSq'>;
export type BladeMotion = Motion & {handle:number};

// 取步前接触点的法向相对速度；步后线速已被求解器抵消，质心线速也无法表示翻转。
export function closingContact(world:R.World, a:R.Collider, b:R.Collider, first?:Motion, second?:Motion) {
  let speed = 0, point: Vector3 | undefined;
  const rotating = first?.spin.lengthSq() || second?.spin.lengthSq();
  world.contactPair(a,b,(m,flipped)=>{
    // 预测接触可能只有近邻而没有冲量。
    const count = m.numSolverContacts();
    if (!count) return;
    const contacts = m.numContacts();
    let active = false;
    for (let i=0; i<contacts; i++) {
      if (m.contactImpulse(i)>0) { active=true; break; }
    }
    if (!active) return;
    const n = m.normal();
    const sign = flipped ? -1 : 1;
    // 纯平移时同一流形各点等速，沿用首个点；旋转时仍比较所有棱角。
    if (!rotating) {
      const closing = ((first?.velocity.dot(n) ?? 0)-(second?.velocity.dot(n) ?? 0))*sign;
      if (closing > speed) {
        speed = closing;
        point = vector(m.solverContactPoint(0)!);
      }
      return;
    }
    const delta = new Vector3(), candidate = new Vector3();
    function normalSpeed(d:Motion | undefined, p:Point) {
      if (!d) return 0;
      return delta.subVectors(p,d.com).crossVectors(d.spin,delta).add(d.velocity).dot(n);
    }
    for (let i=0; i<count; i++) {
      const p = m.solverContactPoint(i,candidate)!;
      const closing = (normalSpeed(first,p)-normalSpeed(second,p)) * sign;
      if (closing > speed) {
        speed = closing;
        (point ??= new Vector3()).copy(p);
      }
    }
  });
  if (point) return {point,speed};
}

function bounds(boxes: Part[]) {
  const min = new Vector3(Infinity, Infinity, Infinity), max = min.clone().negate();
  for (const b of boxes) for (const a of axes) {
    min[a] = Math.min(min[a], b[a] - b[size[a]] / 2);
    max[a] = Math.max(max[a], b[a] + b[size[a]] / 2);
  }
  return {center: min.clone().lerp(max,.5), extent: max.sub(min)};
}

// 以接触点为裂缝起点。边角着地时向内退半块砖，避免切出极薄碎片。
export function cleave(boxes: Part[], point: Point) {
  const {center, extent} = bounds(boxes);
  const u = [...axes].sort((a,b) => extent[b] - extent[a])[0];
  const half = extent[u] / 2 - (boxes[0].role ? Math.max(.16,extent[u]*.28) : .16);
  const plane = Math.max(center[u]-half,Math.min(center[u]+half,point[u]));
  return cutGroups(boxes,u,plane);
}

type Impact = (part: Part, point: [number,number,number], speed: number) => void;
type Cell = {width: number; height: number; depth: number; matrix?: Matrix4};
type Emit = (part: Part, cut: Cut, x: number, y: number, z: number, cell: Cell) => void;
type Scatter = (part: Part, cut: Cut, dir: Vector3, x: number, y: number, z: number, cell: Cell) => void;
type Strike = {id:string; source:string; serial:number; point:[number,number,number]; speed:number; mass:number};
type SupportLink = {box:R.Collider; other:R.Collider; base?:Debris; previous?:SupportLink};
type Slide = {path?:SupportLink; steps:number; retry:number};
const minSpeed = 2.65;
const quietSteps = 42;
const supportRetrySteps = 7;
export type VisibleDebris = Pick<Debris,'serial'|'boxes'|'matrix'|'inverse'|'worldCenter'|'center'|'radiusSq'|'span'|'level'|'material'>;

// 主线程指示器与物理步命中使用相同的局部盒和同距排序。
export function debrisRay<D extends VisibleDebris>(debris:Iterable<D>) {
  const ray = new Vector3(), delta = new Vector3(), origin = new Vector3(), direction = new Vector3();
  return function hit(from: Vector3, dir: Vector3, range: number) {
    let nearest: D | undefined, box: Part | undefined;
    ray.copy(dir).normalize();
    for (const d of debris) {
      // 取有限射线到包围球心的最近点，球半径用半对角线，保留斜向角点命中。
      delta.subVectors(d.worldCenter,from);
      const along = Math.max(0,Math.min(range,delta.dot(ray)));
      if (delta.addScaledVector(ray,-along).lengthSq() > d.radiusSq) continue;
      origin.copy(from).applyMatrix4(d.inverse);
      direction.copy(ray).transformDirection(d.inverse);
      const result = cast(d.boxes,none,origin,direction,range);
      if (result && (!nearest || result.distance < range || (result.distance === range &&
          (result.part.id < box!.id || (result.part.id === box!.id && d.serial < nearest.serial))))) {
        nearest = d;
        box = result.part;
        range = result.distance;
      }
    }
    if (nearest && box) return {piece: nearest, box, distance: range, point: from.clone().addScaledVector(ray,range)};
  }
}

export function createRubble(world: WorldState, physics: R.World, impact: Impact, scatter?: Scatter,
                             fixedId?:(handle:number)=>string|undefined) {
  const {debris} = world;
  const teardown=world.blueprint.experiment==='teardown';
  const sample=world.blueprint.parts.some(p=>p.role);
  const roots=()=>grounding(physics,debris,fixedId);
  const sliding=new Map<Debris,Slide>();
  const syncedSleep=new WeakSet<Debris>();
  const iterations = physics.numSolverIterations;
  const owners = new Map<number, {piece: Debris; box: Part}>();
  const nearby=supportQuery(physics);
  const supports=new Set<{base:Debris; top:Debris; box:R.Collider; other:R.Collider}>();
  const contacts = new Map<Debris, {box: Part; point: Vector3; speed: number; energy: number}>();
  const strikes = new Map<string, Strike>();
  let held: Debris | undefined;
  let serial = 0;
  const stats = {impacts: 0, splits: 0};
  // 按楼只计二次断裂出的结构件，不让家具或邻楼抢占整栋的断裂预算。
  const fragments=new Map<string,number>();
  const fragmentLimit=240;
  function countFragment(d:Debris,delta:number) {
    if (teardown || !d.level || !d.boxes.some(bearingMember)) return;
    const key=assemblyId(d.boxes[0].id);
    fragments.set(key,(fragments.get(key)??0)+delta);
  }
  const origin = new Vector3(), direction = new Vector3(), rotation = new Quaternion();
  const linear = new Vector3(), angular = new Vector3();
  const parts = new Map(world.blueprint.parts.map(p => [p.id,p]));

  function sync(d: Debris) {
    d.body.rotation(rotation);
    rotation.normalize();
    d.body.translation(d.worldCenter);
    d.matrix.compose(d.worldCenter, rotation, unit);
    d.matrix.setPosition(origin.copy(d.worldCenter).sub(direction.copy(d.center).applyQuaternion(rotation)));
    d.inverse.copy(d.matrix).invert();
  }

  function spawn(boxes: Part[], level: number, velocity: Point, spin: Point, transform?: Matrix4, saved?: DebrisState,
                 sheared=false) {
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
    const thin = !structural(boxes[0]) && Math.min(extent.x,extent.y,extent.z) < .08;
    const body = physics.createRigidBody(R.RigidBodyDesc.dynamic().setCcdEnabled(thin)
      .setTranslation(position.x,position.y,position.z).setRotation(q)
      .setLinearDamping(.32).setAngularDamping(.84).setSoftCcdPrediction(.12));
    const d: Debris = {serial:serial++, boxes, body, level, center, matrix: new Matrix4(), inverse: new Matrix4(),
      worldCenter: position, radiusSq: extent.lengthSq() * .25 + 1e-9, extent,
      spin: vector(spin), com: new Vector3(), mass: 0,
      velocity: vector(velocity), span: Math.max(extent.x,extent.y,extent.z), quiet: 0, age: 0,
      anchor:position.clone(),facing:q.clone(),material:saved?.material ?? createMaterialState(boxes),colliders:[],
      reporting:false,materialRevision:0};
    for (const b of boxes) {
      const volume = b.width*b.height*b.depth;
      // 有局部格号的实验件以实际格面接触。普通场景仍留出碎块间的求解间隙。
      const half=b.grid?.origin ? .5 : .493;
      const c = physics.createCollider(R.ColliderDesc.cuboid(b.width*half,b.height*half,b.depth*half)
        .setTranslation(b.x-center.x,b.y-center.y,b.z-center.z)
        .setFriction(sheared ? .035 : .65).setMass(b.id===bladePart.id ? volume*bladeDensity :
          b.grid ? volume*materials[b.material].density : structural(b) ? volume*320 : Math.max(.6,volume*105)),body);
      owners.set(c.handle, {piece:d,box:b});
      d.colliders.push({box:b,collider:c});
      if (sheared) c.setFrictionCombineRule(R.CoefficientCombineRule.Min);
    }
    d.mass = body.mass();
    body.setLinvel(velocity,true);
    body.setAngvel(spin,true);
    if (saved) {
      // 旧版仅保存停稳的残骸，重新唤醒时不再经历新生件的碰撞宽限期。
      d.age = saved.age ?? 5;
      if (saved.damped) {
        body.setAngularDamping(3);
        body.setLinearDamping(1.5);
      }
      freeze(d);
    }
    debris.add(d);
    countFragment(d,1);
    sync(d);
    return d;
  }
  function restoreFriction(d: Debris) {
    sliding.delete(d);
    // 失稳瞬间的滑移面破碎后，堆叠恢复正常的干摩擦。
    for (let i=0;i<d.body.numColliders();i++) {
      const c=d.body.collider(i);
      if (c.frictionCombineRule()!==R.CoefficientCombineRule.Min) continue;
      c.setFriction(.65);
      c.setFrictionCombineRule(R.CoefficientCombineRule.Average);
    }
  }
  function freeze(d: Debris) {
    // 固定后不再计龄；解困件仍须确认接地才恢复摩擦。
    if (d.age<120 && !sliding.has(d)) restoreFriction(d);
    d.body.setLinvel(d.velocity.setScalar(0),false);
    d.body.setAngvel(d.spin.setScalar(0),false);
    d.body.setBodyType(R.RigidBodyType.Fixed,false);
    d.body.sleep();
  }
  function supported(d: Debris) {
    // 只有向下接触固定支点的静止件可以锁定。移动平台上的残片仍由物理引擎管理。
    let resting = false;
    for (let i=0; i<d.body.numColliders() && !resting; i++) {
      const collider = d.body.collider(i);
      physics.contactPairsWith(collider, other => {
        const body = other.parent();
        if (resting || (body && !body.isFixed())) return;
        physics.contactPair(collider,other,(m,flipped) => {
          if (m.numSolverContacts() && m.normal().y * (flipped ? -1 : 1) < -.05) resting = true;
        });
      });
    }
    return resting;
  }
  function envelope(d: Debris) {
    return new Box3().setFromCenterAndSize(d.center,d.extent).applyMatrix4(d.matrix);
  }
  function wake(d: Debris) {
    syncedSleep.delete(d);
    d.quiet = 0;
    if (d.body.isFixed()) d.body.setBodyType(R.RigidBodyType.Dynamic,true);
    d.body.wakeUp();
  }
  function wakeBase(base: Debris) {
    // 底座尚未移动时只记录它原本托住的静止件，侧接触和包围盒空隙不算。
    nearby(base.body,(box,other)=>{
      const top=owners.get(other.handle)?.piece;
      if (!top || top===base || !(top.body.isFixed() || top.body.isSleeping())) return;
      if (supportNormal(box,other)>0) supports.add({base,top,box,other});
    });
    wake(base);
  }
  function checkSupports() {
    // 撞击不一定移走支点。只在实际失托时向上接续追踪，不等松手或全场停稳。
    for (const link of supports) {
      const {base,top,box,other}=link;
      if (debris.has(top) && (top.body.isFixed() || top.body.isSleeping())) {
        if (!debris.has(base) || supportNormal(box,other)<=0) wakeBase(top);
        else if (!base.body.isFixed() && !base.body.isSleeping()) continue;
      }
      supports.delete(link);
    }
  }
  function slide(d: Debris) {
    sliding.set(d,{steps:0,retry:0});
    for (let i=0;i<d.body.numColliders();i++) {
      const c=d.body.collider(i);
      c.setFriction(0);
      c.setFrictionCombineRule(R.CoefficientCombineRule.Min);
    }
  }
  function resting(d: Debris) {
    return d!==held && !contacts.has(d) && (d.body.isFixed() || d.body.isSleeping());
  }
  // 固定残骸本身不是根。只沿局部向下接触找一条到静态面的路径，互托不能自证接地。
  function findSupport(start: Debris) {
    const queue=new Map<Debris,SupportLink|undefined>([[start,undefined]]);
    let root:SupportLink|undefined;
    for (const [piece,previous] of queue) {
      nearby(piece.body,(box,other)=>{
        if (root) return;
        const base=owners.get(other.handle)?.piece;
        if (base) {
          if (queue.has(base) || !resting(base)) return;
        } else {
          const body=other.parent();
          if (body && !body.isFixed()) return;
        }
        if (supportNormal(box,other)>=0) return;
        const link={box,other,base,previous};
        if (base) queue.set(base,link);
        else root=link;
      });
      if (root) return root;
    }
  }
  function intact(path: SupportLink) {
    for (let link:SupportLink|undefined=path;link;link=link.previous) {
      const {box,other,base}=link;
      if (!box.isValid() || !other.isValid() || !box.isEnabled() || !other.isEnabled() ||
          box.isSensor() || other.isSensor()) return false;
      const body=other.parent();
      if (base ? !resting(base) : body && !body.isFixed()) return false;
      if (supportNormal(box,other)>=0) return false;
    }
    return true;
  }
  function checkSlides() {
    for (const [d,state] of sliding) {
      if (d===held || contacts.has(d) || (state.path && !intact(state.path))) {
        state.path=undefined;
        state.steps=state.retry=0;
        continue;
      }
      // 无根时降低局部搜索频率；找到后逐步复核原链，换支点不累计。
      if (!state.path) {
        if (state.retry>0) { state.retry--; continue; }
        state.path=findSupport(d);
        if (!state.path) { state.retry=supportRetrySteps-1; continue; }
      }
      if (++state.steps>=quietSteps) restoreFriction(d);
    }
  }
  function wakeStack(sources: Box3[]) {
    if (!sources.length || !debris.size) return;
    // 静止残块可能叠在另一块上。只传播到与移除区域相接的堆，不唤醒整条街。
    const near = new Map<Debris,Box3>();
    for (const d of debris) {
      if (d.body.isFixed() || d.body.isSleeping()) near.set(d,envelope(d));
    }
    const direct = sources.length;
    for (const [index,source] of sources.entries()) {
      source.expandByScalar(.04);
      for (const [d,b] of near) {
        // 取走上层物体不应反向唤醒整座底座。直接受切削影响的盒不作方向过滤。
        if (index>=direct && b.max.y<source.min.y+.08) continue;
        if (!source.intersectsBox(b)) continue;
        near.delete(d);
        sources.push(b);
        wake(d);
      }
    }
  }
  function wakeAt(boxes: readonly Part[]) {
    if (debris.size) wakeStack(boxes.map(b =>
      new Box3().setFromCenterAndSize(vector(b),new Vector3(b.width,b.height,b.depth))));
  }
  function wakeAround(piece: Debris) {
    wakeStack([envelope(piece)]);
  }
  function wakeBlade(matrix: Matrix4) {
    const {width,height,depth} = bladePart;
    wakeStack([new Box3().setFromCenterAndSize(vector(bladePart),new Vector3(width,height,depth)).applyMatrix4(matrix)]);
  }
  function remove(d: Debris) {
    sliding.delete(d);
    if (d === held) held = undefined;
    for (let i = 0; i < d.body.numColliders(); i++) owners.delete(d.body.collider(i).handle);
    physics.removeRigidBody(d.body);
    debris.delete(d);
    countFragment(d,-1);
  }
  function replace(d: Debris, children: Part[][], level: number) {
    const v = vector(d.body.linvel()), w = vector(d.body.angvel()), center = vector(d.body.worldCom());
    const wasSliding=sliding.has(d);
    remove(d);
    for (const boxes of children) {
      const child = spawn(boxes,level,v,w,d.matrix);
      child.material = childMaterialState(d.material,boxes);
      if (wasSliding) slide(child);
      // 每片继承求解后原刚体在新质心处的速度，不施加额外分离冲量。
      child.velocity.copy(w).cross(vector(child.body.worldCom()).sub(center)).add(v);
      child.body.setLinvel(child.velocity,true);
    }
  }
  function split(d: Debris, box: Part, point: Vector3, speed: number, energy: number) {
    if (box.protected) return false;
    const rule = materialRule(d.boxes);
    const local = point.clone().applyMatrix4(d.inverse);
    if (rule.pure && speed > rule.threshold &&
        ['glass','wood','brick','concrete','rebar','metal-beam'].includes(rule.response)) {
      const previousAngle=d.material.bend?.angle??0;
      materialImpact(d.material,speed,local,d.boxes);
      d.materialRevision++;
      const bend=d.material.bend;
      if (bend && !bend.broken && bend.angle>previousAngle) {
        const delta=2*Math.atan(Math.tan(bend.angle/2)-Math.tan(previousAngle/2));
        replace(d,[bendBoxes(d.boxes,delta)],d.level);
        return false;
      }
      const children = fractureByMaterial(d.boxes, speed, local,d.material);
      if (rule.response==='brick' && children.length===1) {
        if(children[0].length>d.boxes.length) replace(d,children,d.level);
        return false;
      }
      if (children.length > 1) {
        replace(d, children, d.level + (rule.response === 'glass' ? 1 : 0));
        return true;
      }
    }
    // 保留材料接触响应，连通实验不走结构件的长轴劈裂和数量预算。
    if (teardown || rule.response === 'metal-beam') return false;
    const frame=d.boxes.find(bearingMember);
    if (!frame && (!structural(box) || box.grid)) {
      const threshold = {glass:6, wood:95, fabric:160, metal:350, concrete:220, brick:150}[box.material];
      if (d.level > 0 || energy < threshold) return false;
      // 求解后接触点可能已在表面之外，将它投回实际接触的子件，避免削掉整组的第一件。
      for (const a of axes) {
        const r = box[size[a]]/2;
        local[a] = Math.max(box[a]-r,Math.min(box[a]+r,local[a]));
      }
      const dir = d.velocity.clone().negate().normalize();
      if (!dir.lengthSq()) dir.set(0,1,0);
      const cut = chiselCut(box,local,dir.clone().transformDirection(d.inverse),false,box);
      return chip(d,box,point,cut,false,(p,c,x,y,z,cell)=>scatter?.(p,c,dir,x,y,z,cell),d.level+1);
    }
    const available=frame ? fragmentLimit-(fragments.get(assemblyId(frame.id))??0)+Number(d.level>0) : 491-debris.size;
    if (d.level >= 2 || d.span <= 1.45 || available<2 || d.boxes.some(b=>b.protected || b.grid)) return false;
    // 金属梁低速保持原形，达到断裂阈值后才进入两段碰撞分离。
    if (frame && materialRule([frame]).response === 'metal-beam' && (speed < 9 || energy < 2100)) return false;
    const concrete = (frame??box).material === 'concrete';
    if (speed < (concrete ? 4.6 : 3.8) + d.level * 1.6 || energy < (concrete ? 1700 : 950)) return false;
    const children = cleave(d.boxes,point.clone().applyMatrix4(d.inverse));
    if (children.length < 2 || children.length > available) return false;
    if (d.body.isFixed()) wakeAround(d);
    replace(d,children,d.level+1);
    return true;
  }

  const hit = debrisRay(debris);
  function chisel({piece: d, point, box}: NonNullable<ReturnType<typeof hit>>, dir: Vector3, area: boolean,
                  emit: Emit, single = false) {
    const original = parts.get(box.id)!;
    if (original.protected || box.protected) return;
    // 碰撞劈开的残块仍在原件局部坐标上切割；变换仅用于投射工具和散块。
    const local = point.clone().applyMatrix4(d.inverse);
    const localDir = dir.clone().transformDirection(d.inverse);
    const cut = area ? areaCut(original,local)
      : chiselCut(original,local,localDir,single,box);
    // 硬质材料的侧面可能比锤击进深还厚，命中后至少移除正对的一个格子。
    if (!chip(d,box,point,cut,area,emit,d.level) && !cut.single) {
      chip(d,box,point,chiselCut(original,local,localDir,true,box),false,emit,d.level);
    }
  }
  function pulse(d: Debris, point: Vector3, emit: Emit) {
    const box = d.boxes[0];
    return chip(d,box,point,areaCut(box,point.clone().applyMatrix4(d.inverse)),true,emit,d.level);
  }
  function chip(d: Debris, box: Part, point: Vector3, hitCut: Cut, area: boolean, emit: Emit, level: number) {
    const center = new Vector3();
    let changed = false;
    const boxes = d.boxes.flatMap(b=>{
      if ((hitCut.single && b!==box) || b.protected) return [b];
      const source = parts.get(b.id)!;
      const cut = b===box ? hitCut : area ? areaCut(source,hitCut) : retune(source,hitCut);
      const worldCut = {...cut, x:point.x,y:point.y,z:point.z};
      return carve(source,[cut.single && cut.thin ? {...cut,thin:undefined} : cut],.1,(x,y,z,cell) => {
        changed = true;
        center.set(x,y,z).applyMatrix4(d.matrix);
        emit(source,worldCut,center.x,center.y,center.z,{...cell,matrix:d.matrix});
      },[b]);
    });
    if (!changed) return false;
    const finish=world.cutLog && beginCut(world,d.serial);
    wakeAround(d);
    replace(d,!teardown && roadside(box.id) ? clusters(boxes) : connected(boxes),level);
    finish?.();
    return true;
  }
  const buildingBoxes = new Map<string,number>();
  const heavyLoad = 220, denseBodies = 300;
  // Rapier 任一方订阅即上报。两边的速度上界都不足半阈值时，只保留物理解算。
  function reportContacts(d: Debris) {
    const half = minSpeed / 2;
    const speedSq = d.velocity.lengthSq();
    const active = speedSq >= half * half ||
      Math.sqrt(speedSq) + 2 * Math.sqrt(d.radiusSq * d.spin.lengthSq()) >= half;
    if (d.reporting === active) return;
    d.reporting = active;
    for (const {collider} of d.colliders) {
      collider.setActiveEvents(active ? R.ActiveEvents.COLLISION_EVENTS : R.ActiveEvents.NONE);
    }
  }
  function before(target?: Vector3, prepare?:(center:Point,velocity:Point,radius:number)=>void) {
    let active = 0, activeBoxes = 0;
    let heavyBuildings = 0;
    const checkDensity = sample && debris.size>denseBodies;
    buildingBoxes.clear();
    for (const d of debris) {
      if (d.body.isFixed()) continue;
      if (d.body.isSleeping()) {
        d.velocity.setScalar(0);
        d.spin.setScalar(0);
        continue;
      }
      active++;
      activeBoxes += d.boxes.length;
      // 单栋大堆和撞落的零星邻墙仍需原精度。按原楼号统计进入四轮档的负载。
      if (checkDensity && heavyBuildings<2 && d.boxes[0].role) {
        const id = assemblyId(d.boxes[0].id);
        const prior = buildingBoxes.get(id) ?? 0;
        const boxes = prior+d.boxes.length;
        buildingBoxes.set(id,boxes);
        if (prior<=2*heavyLoad && boxes>2*heavyLoad) heavyBuildings++;
      }
      if (d === held && target) {
        const v = target.clone().sub(d.body.translation()).multiplyScalar(12).clampLength(0,8);
        d.body.setLinvel(v,true);
        d.body.setAngvel({x:0,y:0,z:0},true);
      }
      d.body.linvel(d.velocity);
      d.body.angvel(d.spin);
      d.body.worldCom(d.com);
      reportContacts(d);
      // 复合体质心可偏离包围盒中心，旋转时最远点距质心不超过整条对角线。
      prepare?.(d.com,d.velocity,2*Math.sqrt(d.radiusSq));
    }
    // 同一块残墙可带数十个碰撞盒。分级恢复求解次数，避免刚低于峰值就跳回十次。
    const load = Math.max(active,activeBoxes/2);
    // 多楼同时失稳的密集阶段才再减一轮，回落后按原档位压稳堆叠。
    const dense = heavyBuildings>=2 && active>denseBodies && activeBoxes>1600;
    const count = Math.min(iterations,dense ? 3 : load>heavyLoad ? 4 : load>160 ? 6 : iterations);
    if (physics.numSolverIterations!==count) physics.numSolverIterations=count;
    return active>0;
  }
  function contact(a: number, b: number, id?: string, blade?:BladeMotion) {
    const ownerA = owners.get(a), ownerB = owners.get(b);
    const left = ownerA && ownerA.piece !== held && ownerA.piece.age > 4 ? ownerA.piece : undefined;
    const right = ownerB && ownerB.piece !== held && ownerB.piece.age > 4 ? ownerB.piece : undefined;
    if (!left && !right) return;
    const first = ownerA?.piece ?? (blade?.handle===a ? blade : undefined);
    const second = ownerB?.piece ?? (blade?.handle===b ? blade : undefined);
    // 旋转楼板的边缘可能比质心快；用线速和角速的上界剔除轻触。
    const speedSq = first && second ? first.velocity.distanceToSquared(second.velocity)
      : (left ?? right)!.velocity.lengthSq();
    if (speedSq < minSpeed * minSpeed) {
      const rotational = (d?: Motion) => d ? 2 * Math.sqrt(d.radiusSq * d.spin.lengthSq()) : 0;
      if (Math.sqrt(speedSq) + rotational(first) + rotational(second) < minSpeed) return;
    }
    const ca = physics.getCollider(a), cb = physics.getCollider(b);
    if (!ca || !cb) return;
    const hit = closingContact(physics,ca,cb,first,second);
    if (!hit || hit.speed < minSpeed) return;
    const {point,speed} = hit;
    const mass = first && second ? first.mass * second.mass / (first.mass + second.mass) : (left ?? right)!.mass;
    const energy = .5 * mass * speed ** 2;
    for (const d of [left,right]) if (d && (contacts.get(d)?.energy ?? 0) < energy) {
      contacts.set(d,{box:(d===first ? ownerA : ownerB)!.box,point,speed,energy});
    }
    // 同一固定构件可能有多个碰撞盒，每步只上报法向动能最大的一次。
    if (id && (!first || !second)) {
      const old = strikes.get(id);
      if (!old || mass * speed ** 2 > old.mass * old.speed ** 2) {
        const owner=(ownerA ?? ownerB)!;
        strikes.set(id,{id,source:owner.box.id,serial:owner.piece.serial,point:[point.x,point.y,point.z],speed,mass});
      }
    }
  }
  function after() {
    for (const d of debris) {
      if (d.body.isFixed()) continue;
      d.age++;
      if (d.age === 120) {
        if (!sliding.has(d)) restoreFriction(d);
        d.body.setAngularDamping(3);
        d.body.setLinearDamping(1.5);
      }
      // 入睡那一步仍需提交最终姿态；连续休眠时不重复求逆矩阵。
      if (d.body.isSleeping()) {
        if (!syncedSleep.has(d)) {
          sync(d);
          syncedSleep.add(d);
        }
        continue;
      }
      syncedSleep.delete(d);

      sync(d);
      if (d === held) continue;
      const v = d.body.linvel(linear), w = d.body.angvel(angular);
      // 压在大板间的细杆受离散接触挤压时，限制求解器注入的反弹能量。
      if (v.y > 2.5 || Math.hypot(v.x,v.z) > 7) {
        d.body.setLinvel(vector(v).setY(Math.min(2.5,v.y)).clampLength(0,7),true);
      }
      if (Math.hypot(w.x,w.y,w.z)>6) d.body.setAngvel(vector(w).clampLength(0,6),true);
      const pos = d.worldCenter;
      if (d.anchor.distanceTo(pos) > .055 || Math.abs(d.facing.dot(rotation)) < .999) {
        d.anchor.copy(pos);
        d.facing.copy(rotation);
        d.quiet = 0;
      } else if (++d.quiet >= quietSteps && !contacts.has(d)) {
        if (supported(d)) freeze(d);
        else d.quiet = quietSteps-supportRetrySteps;
      }
    }
    if (supports.size) checkSupports();
    if (sliding.size) checkSlides();
    for (const [d,{box,point,speed,energy}] of contacts) {
      stats.impacts++;
      impact(box,[point.x,point.y,point.z],speed);
      if (split(d,box,point,speed,energy)) stats.splits++;
      else if (debris.has(d) && (d.body.isFixed() || d.body.isSleeping())) wakeBase(d);
    }
    contacts.clear();
    const hits = [...strikes.values()];
    strikes.clear();
    // 冻结后接触流消失，静止岛可能在下方支点被搬走后错误地停在空中。
    if (sample && debris.size && stable()) {
      const support=roots();
      for (const d of debris) {
        // 遍历期间切出的新件未参与本轮检测，不能当作已接地。
        const root=support.get(d.serial);
        if (root===undefined) continue;
        if (root!==null) {
          if (sliding.has(d) || d.age<120) restoreFriction(d);
          continue;
        }
        // 复合件可能横卡在两堵墙之间。滑移仍不能释放时按原断裂规则解开，
        // 不把纯侧向夹持视作向下支承，也不删除残材。
        if (!teardown && sliding.has(d) && d.span>.4 && d.level<5 && !d.boxes.some(b=>b.protected)) {
          const pieces=cleave(d.boxes,d.center);
          if (pieces.length>1) {
            replace(d,pieces,d.level+1);
            stats.splits++;
            continue;
          }
        }
        slide(d);
        wake(d);
      }
    }
    return hits;
  }

  function stable() {
    if (held) return false;
    for (const d of debris) if (!d.body.isFixed() && !d.body.isSleeping()) return false;
    return true;
  }
  function save(): DebrisState[] {
    return Array.from(debris, d => {
      const {x,y,z} = d.body.translation(), q = d.body.rotation();
      return {x,y,z,qx:q.x,qy:q.y,qz:q.z,qw:q.w,level:d.level,age:Math.min(120,d.age),
        damped:d.body.linearDamping() === 1.5 ? true : undefined, material:d.material,
        boxes:d.boxes.map(({id,x,y,z,width,height,depth}) => ({id,x,y,z,width,height,depth}))};
    });
  }
  function reset(saved: DebrisState[] = []) {
    for (const d of debris) remove(d);
    supports.clear();
    contacts.clear();
    strikes.clear();
    stats.impacts = stats.splits = 0;
    fragments.clear();
    serial = 0;
    const zero = new Vector3();
    for (const r of saved) {
      const boxes = r.boxes.map(b => {
        const {x,y,z,width,height,depth} = b;
        return {...sourceSlice(parts.get(b.id)!,b),x,y,z,width,height,depth};
      });
      spawn(boxes,r.level,zero,zero,undefined,r);
    }
  }
  return { spawn, hit, chisel, pulse, before, contact, after, wakeAt, wakeBlade, save, reset, stats, roots,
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
    stable,
  };
}
