import {Vector3} from 'three/webgpu';
import type {WorldState} from '../world/state.ts';
import type {projection} from '../rendering/changes.ts';
import type {setupGrip} from '../gameplay/grab.ts';
import type {ApartmentPart as Part} from '../world/apartment.ts';
import type {SaveSnapshot} from '../persistence/snapshot.ts';
import {cast, damage, hardness, type Mark} from './damage.ts';
import {carve, chiselCut, type Cut} from './fracture.ts';
import {separate} from './connectivity.ts';
import {unsupported} from './bearing.ts';
import {mounts} from './mounts.ts';
import {fragments} from './fragments.ts';
import {openWindows} from '../world/windows.ts';
import {cell, foundation, structural} from './structure.ts';
import {assemblies, assemblyId, road, roadside, unanchored, voxelized} from './assemblies.ts';
import {instances, unsupportedComponents} from '../engine/instance.ts';

const volume = (parts: Part[]) => parts.reduce((v,p) => v+p.width*p.height*p.depth,0);
export function collapse(world: WorldState, view: ReturnType<typeof projection>, grip: Awaited<ReturnType<typeof setupGrip>>) {
  const {parts} = world.blueprint;
  const {cuts,remnants,marks,missing,supports} = world;
  const {rubble} = grip;
  const {effects} = view;
  const rest = new Vector3();
  const models = instances(parts);
  const house = parts.filter(p=>!p.grid && !roadside(p.id) && !road(p.id));
  const checkSupport = house.some(foundation);
  const detached = mounts(house);
  const street = assemblies(parts);
  const terrain = parts.filter(p=>road(p.id));
  const bases = [...street].filter(([id])=>id.startsWith('prop/')).map(([id,group])=>({
    id, feet:group.filter(b=>b.y-b.height/2<=.19),
  }));
  const changedGroups = new Map<string,Vector3>();
  const removed: Part[] = [];
  let changedStructure=false;
  const frames = new Map<Part, Part[]>();
  for (const p of house) {
    const boxes = openWindows(p);
    if (boxes[0] !== p) frames.set(p,boxes);
  }
  const lastImpact = new Map<string,number>();
  let secondary = 0;
  let dirty = false;
  function refresh() {
    world.surfaces = parts.flatMap(p => missing.has(p.id) ? [] : remnants.get(p.id) ?? [p]);
    dirty = false;
  }
  function remove(p: Part) {
    missing.add(p.id);
    removed.push(p);
    grip.remove(p.id);
    dirty = true;
  }
  function restore(save: SaveSnapshot | null) {
    removed.length=0;
    changedGroups.clear();
    changedStructure=false;
    lastImpact.clear();
    secondary = 0;
    rubble.reset();
    world.reset();
    effects.reset();
    for (const [part,boxes] of frames) remnants.set(part.id,boxes);
    if (save) {
      damage(parts,marks,missing,save.damage);
      for (const {id,...cut} of save.cuts) {
        if (!cuts.has(id)) cuts.set(id,[]);
        cuts.get(id)!.push(cut);
      }
      for (const [id,list] of cuts) {
        const part = view.parts.get(id)!;
        const carved = carve(part,list).flatMap(openWindows);
        const boxes = list.some(c=>c.released) ? separate(part,carved).fixed : carved;
        if (!boxes.length) missing.add(id);
        remnants.set(id,boxes);
      }
      for (const i of save.failed) {
        supports.failed.add(i);
        // 旧档的 failed 表示整跨消失；新档只按真实脱落件恢复。
        if (!save.retained) for (const p of supports.sections[i].members) {
          missing.add(p.id);
          supports.retained.set(p.id,[]);
        }
      }
      for (const {id,boxes} of save.retained ?? []) {
        const p = view.parts.get(id)!;
        const fixed = boxes.map(b=>({...p,x:b.x,y:b.y,z:b.z,width:b.width,height:b.height,depth:b.depth}));
        supports.retained.set(id,fixed);
        remnants.set(id,fixed);
        if (!fixed.length) missing.add(id);
      }
      supports.stress.splice(0,24,...save.stress);
    }
    grip.restore(save?.sign);
    if (save) rubble.reset(save.rubble);
    else for (const [id,group] of models) releaseGroup(id,rest,group);
    removed.length=0;
    refresh();
  }
  function carvePanel(p: Part, cut: Cut, dir:Vector3, eye?:Vector3) {
    if (p.protected) return;
    const list = cuts.get(p.id) ?? [];
    const before = remnants.get(p.id) ?? [p];
    // 旧切口重放会再次包含已脱落的岛。只对上一帧仍在墙上的材料发射、生成刚体。
    const partial = supports.retained.has(p.id);
    const released = partial || list.some(c=>c.released);
    const present = (x:number,y:number,z:number) => (!released && !p.id.startsWith('shell/')) || before.some(b=>
      2*Math.abs(x-b.x) <= b.width+1e-7 && 2*Math.abs(y-b.y) <= b.height+1e-7 && 2*Math.abs(z-b.z) <= b.depth+1e-7);
    const carved = carve(p,partial?[cut]:[...list,cut],.1,(x,y,z,cell)=>{
      if (present(x,y,z)) effects.blocks.emit(p,cut,dir,x,y,z,{...cell,eye});
    },partial?before:undefined).flatMap(openWindows);
    const {fixed:boxes,loose} = p.grid || foundation(p) || roadside(p.id) || road(p.id)
      ? {fixed:carved,loose:[]} : separate(p,carved);
    const loss = volume(before) - volume(boxes);
    if (loss < 1e-9) return;
    for (const group of loose) {
      const b = group[0];
      if (!present(b.x,b.y,b.z)) continue;
      if (volume(group) < .004 || world.debris.size >= 490) {
        for (const chip of group) effects.blocks.emit(p,cut,dir,chip.x,chip.y,chip.z);
      } else {
        rubble.spawn(group,0,rest,rest);
      }
    }
    cuts.set(p.id,[...list,loose.length ? {...cut,released:true} : cut]);
    remnants.set(p.id,boxes);
    if (partial) supports.retained.set(p.id,boxes);
    if (structural(p)) changedStructure = true;
    if (p.grid) changedGroups.set(p.grid.group,dir);
    if (roadside(p.id)) changedGroups.set(assemblyId(p.id),dir);
    if (road(p.id)) for (const {id,feet} of bases) {
      if (feet.some(b=>Math.abs(b.x-cut.x)<b.width/2+cut.radius*1.15 &&
          Math.abs(b.z-cut.z)<b.depth/2+cut.radius*1.15)) changedGroups.set(id,dir);
    }
    removed.push(p);
    marks.delete(p.id);
    if (!boxes.length) remove(p);
    else grip.replace(p.id,boxes);
    dirty = true;
  }
  function breakFixture(p:Part,point:Mark['point'],dir:Vector3) {
    const hit = new Vector3(...point);
    const glass = p.material==='glass';
    const pieces = fragments(p,hit,Math.min(600-world.debris.size,world.debris.size>280?2:9));
    for (const [i,piece] of pieces.entries()) {
      const offset = new Vector3().copy(piece).sub(hit);
      // 玻璃中心被打入室内，受弯的边缘可反弹到击打侧。
      const recoil = glass && offset.lengthSq()>.09 && i%3===1;
      const force = glass ? (recoil ? -2.05 : 2.6) : 1.25;
      const velocity = dir.clone().multiplyScalar(force/(1+offset.lengthSq()));
      const spin = offset.clone().cross(velocity).multiplyScalar(glass?5:2);
      velocity.addScaledVector(offset,glass?1.6:.55);
      rubble.spawn([piece],1,velocity,spin);
    }
    effects.burst(p,point);
  }
  function apply(event: Mark, dir=new Vector3(0,-1,0), eye?:Vector3) {
    const p = view.parts.get(event.id)!;
    if (missing.has(p.id)) return;
    if (voxelized(p) || cuts.has(p.id)) {
      const [x,y,z] = event.point;
      carvePanel(p,chiselCut(p,{x,y,z},dir),dir,eye);
      effects.burst(p,event.point,dir);
      return;
    } else {
      damage(parts,marks,missing,[event]);
      if (missing.has(p.id)) {
        remove(p);
        // 侧招下方的薄布搭在玻璃棚面上。失去托板时只撕掉重叠的布幅。
        if (p.id==='shell/canopy') for (const strip of parts) {
          if (strip.material!=='fabric' || !strip.id.startsWith('decor/') || missing.has(strip.id)) continue;
          if (Math.abs(strip.x-p.x)*2 >= strip.width+p.width || Math.abs(strip.z-p.z)*2 >= strip.depth+p.depth) continue;
          apply({id:strip.id,amount:hardness.fabric,point:[strip.x,strip.y,strip.z]});
        }
        breakFixture(p,event.point,dir);
      } else if (p.material==='glass') effects.tapGlass();
      else effects.burst(p,event.point,dir);
    }
    dirty = true;
  }
  function strike(from: Vector3, dir: Vector3, area: boolean, single = false) {
    const range = area ? 8 : 3;
    const hit = cast(world.surfaces,missing,from,dir,range);
    const loose = rubble.hit(from,dir,hit?.distance ?? range);
    if (loose) {
      if (loose.box.protected) return false;
      effects.burst(loose.box,loose.point.toArray(),dir,area,single);
      rubble.chisel(loose,dir,area,(part,cut,x,y,z,cell)=>effects.blocks.emit(part,cut,dir,x,y,z,{...cell,eye:from}),single);
      dirty = true;
      return true;
    }
    if (!hit) return false;
    const {x,y,z} = hit.point;
    const p = view.parts.get(hit.part.id)!;
    if (p.protected) return false;
    if (!area) {
      if (!single && !voxelized(p) && !cuts.has(p.id)) {
        apply({id:p.id,amount:1,point:[x,y,z]},dir,from);
        return true;
      }
      const cut = chiselCut(p,hit.point,dir,single,hit.part);
      carvePanel(p,cut,dir,from);
      if (!single) {
        // 同一次挥锤在相邻分区和同一装配件上共用落点，不穿透背后的独立物体。
        const group = p.grid ? models.get(p.grid.group)! :
          roadside(p.id) ? street.get(assemblyId(p.id))! : road(p.id) ? terrain : house;
        for (const b of group) {
          if (b === p || missing.has(b.id) || !voxelized(b)) continue;
          if (Math.abs(b.x-x)>b.width/2+cut.radius*1.15 || Math.abs(b.y-y)>b.height/2+cut.radius*1.15 ||
              Math.abs(b.z-z)>b.depth/2+cut.radius*1.15) continue;
          if (structural(p) && (!structural(b) || p.kind!==b.kind)) continue;
          carvePanel(b,cut,dir,from);
        }
      }
      effects.burst(p,[x,y,z],dir,false,single);
      return true;
    }
    const cut = {x,y,z,radius:1.16};
    for (const b of parts) {
      if (missing.has(b.id)) continue;
      const dx = Math.max(0,Math.abs(b.x-x)-b.width/2);
      const dy = Math.max(0,Math.abs(b.y-y)-b.height/2);
      const dz = Math.max(0,Math.abs(b.z-z)-b.depth/2);
      const dist = Math.hypot(dx,dy,dz);
      if (dist > 1.32) continue;
      if (voxelized(b) || cuts.has(b.id)) {
        if (b.kind === 'floor' && p.kind !== 'floor' && dy > .32) continue;
        if (road(b.id) && !road(p.id) && dy>.32) continue;
        carvePanel(b,structural(b) ? cut : {...cut,axis:'y',depth:cut.radius},dir,from);
      } else if (dist < 1.08) {
        const trim = b.id.startsWith('decor/') || b.id.startsWith('shell/window/');
        const amount = trim && dist<.78 ? hardness[b.material] : Math.max(1,4.5-2.4*dist);
        apply({id:b.id,amount,point:[
          b.x+Math.max(-b.width/2,Math.min(b.width/2,x-b.x)),
          b.y+Math.max(-b.height/2,Math.min(b.height/2,y-b.y)),
          b.z+Math.max(-b.depth/2,Math.min(b.depth/2,z-b.z)),
        ]},dir,from);
      }
    }
    if (voxelized(p) || cuts.has(p.id)) {
      effects.burst(p,[x,y,z],dir,true);
    }
    if (structural(p)) {
      for (let i=0;i<4 && world.debris.size < 250;i++) {
        const a = i*1.71 + x, dx = Math.cos(a)*.48, dy = Math.sin(a)*.48;
        const chip = {...p, width:.17+.18*Math.abs(dx),height:.13+.21*Math.abs(dy),depth:.15,
          x:x+dx*(1-Math.abs(dir.x))-dir.x*.31,y:y+dy-dir.y*.31,z:z+dx*Math.abs(dir.x)-dir.z*.31};
        rubble.spawn([chip],4,{x:dx*5-dir.x*2,y:1.7+dy*3,z:dy*4-dir.z*2},{x:a,y:3,z:5});
      }
    }
    return true;
  }
  // 每构件取本步最重一击，过滤擦碰与同一落点的接触抖动。
  function crush({id,point,speed,mass}: {id:string;point:[number,number,number];speed:number;mass:number}) {
    const p = view.parts.get(id);
    if (!p || p.protected || missing.has(id) || foundation(p) || road(id) || world.tick - (lastImpact.get(id) ?? -Infinity) < 18) return;
    const energy = .5 * mass * speed * speed;
    const threshold = p.material === 'glass' ? 45 : structural(p) ? (p.material === 'brick' ? 950 : 1750) : 310;
    if (energy < threshold) return;
    lastImpact.set(id,world.tick);
    if (!structural(p)) {
      apply({id,point,amount:Math.min(6,1+energy/threshold)});
    } else {
      const [x,y,z] = point;
      const direction = new Vector3(p.x-x,p.y-y,p.z-z).normalize();
      const cut = chiselCut(p,{x,y,z},direction);
      const scale = Math.min(2.5,Math.sqrt(energy/threshold));
      const previous = cuts.get(id);
      carvePanel(p,{...cut,radius:cut.radius*scale,depth:cut.depth!*scale},direction);
      if (previous === cuts.get(id)) return;
    }
    secondary++;
  }
  function release() {
    const falling = unsupported(house,missing,remnants);
    for (const {part,boxes} of falling) {
      const before = remnants.get(part.id) ?? [part];
      const keep = before.filter(b=>!boxes.includes(b));
      supports.retained.set(part.id,keep);
      supports.failed.add(cell(part));
      remnants.set(part.id,keep);
      if (!keep.length) remove(part);
      else grip.replace(part.id,keep);
      removed.push(...boxes);
    }
    // 所有失托的固定盒先撤走。没有人为的外抛和初始自旋。
    for (const {boxes} of falling) rubble.spawn(boxes,0,rest,rest);
  }
  function dropAttachments() {
    for (const p of detached(missing,remnants)) {
      remove(p);
      supports.retained.set(p.id,[]);
      rubble.spawn(remnants.get(p.id) ?? [p],0,rest,rest);
    }
    if (world.sign?.detached===false && changedStructure) {
      const held = parts.some(p=>p.id.startsWith('shell/front@') && !missing.has(p.id) &&
        (remnants.get(p.id) ?? [p]).some(b=>Math.abs(b.x+8.02)<=b.width/2+.04 &&
          [3.71,5.3].some(y=>Math.abs(b.y-y)<=b.height/2+.04)));
      if (!held) grip.unmount();
    }
  }
  function releaseGroup(id: string,dir:Vector3,members:Part[]) {
    const current = members.flatMap(p=>missing.has(p.id) ? [] : remnants.get(p.id) ?? [p]);
    const groups = members[0].grid ? unsupportedComponents(current) : unanchored(id,current,terrain.length ? b=>{
      const bottom = b.y-b.height/2;
      for (const dx of [-.47,0,.47]) for (const dz of [-.47,0,.47])
        if (world.ground(b.x+dx*b.width,b.z+dz*b.depth) >= bottom-.04) return true;
      return false;
    } : undefined);
    if (!groups.length) return;
    const loose = new Set(groups.flat());
    for (const p of members) {
      if (missing.has(p.id)) continue;
      const before = remnants.get(p.id) ?? [p];
      const keep = before.filter(b=>!loose.has(b));
      if (keep.length === before.length) continue;
      supports.retained.set(p.id,keep);
      remnants.set(p.id,keep);
      if (!keep.length) remove(p);
      else grip.replace(p.id,keep);
    }
    // 先撤掉所有静态碰撞体，再按连通组创建刚体，保留每块的材质和局部位置。
    for (const boxes of groups) {
      if (id.startsWith('prop/tree:') || id.startsWith('prop/pole:')) {
        const push = new Vector3(dir.x,0,dir.z).multiplyScalar(1.3);
        const spin = new Vector3(push.z,0,-push.x).multiplyScalar(.46);
        rubble.spawn(boxes,0,push,spin);
      } else rubble.spawn(boxes,0,rest,rest);
    }
  }
  function step() {
    if (!dirty) return false;
    if (checkSupport && changedStructure) release();
    if (removed.some(p=>!p.grid && !roadside(p.id) && !road(p.id))) dropAttachments();
    for (const [id,dir] of changedGroups) releaseGroup(id,dir,models.get(id) ?? street.get(id)!);
    changedGroups.clear();
    changedStructure = false;
    if (removed.length && world.debris.size) rubble.wakeAt(removed);
    removed.length=0;
    refresh();
    return true;
  }
  return {strike, apply, crush, step,restore, get secondary() {return secondary;}};
}
