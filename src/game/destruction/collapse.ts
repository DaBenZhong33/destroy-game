import {pitch} from '../engine/pitch.ts';
import {Vector3} from 'three/webgpu';
import type {WorldState} from '../world/state.ts';
import type {projection} from '../rendering/changes.ts';
import type {setupGrip} from '../gameplay/grab.ts';
import type {ApartmentPart as Part} from '../world/apartment.ts';
import type {SaveSnapshot} from '../persistence/snapshot.ts';
import {damage, type Mark} from './damage.ts';
import {bladeLocal,resolveTarget} from '../gameplay/target.ts';
import {bladePart} from '../world/blade.ts';
import {areaCut, carve, chiselCut, retune, type Cut} from './fracture.ts';
import {cutGroups,replayFixed,separate} from './connectivity.ts';
import {unsupported} from './bearing.ts';
import {failure,fractureFrame,recoil,wallBays} from './buckling.ts';
import {mounts} from './mounts.ts';
import {openWindows} from '../world/windows.ts';
import {sourceSlice} from '../world/awning.ts';
import {cell, foundation, structural} from './structure.ts';
import {assemblies, assemblyId, road, roadside, unanchored, clusters} from './assemblies.ts';
import {instances, unsupportedComponents} from '../engine/instance.ts';
import {interiorPart} from '../interior/identity.ts';
import {interiorSupport} from '../interior/support.ts';
import {createMaterialState, materialImpact} from './materialRules.ts';
import {beginCut} from './cutRecord.ts';

const volume = (parts: Part[]) => parts.reduce((v,p) => v+p.width*p.height*p.depth,0);
type Projection = ReturnType<typeof projection>;
type View = {
  parts: Projection['parts'];
  effects: Pick<Projection['effects'],'reset'|'burst'|'impact'|'tick'> & {
    blocks: Pick<Projection['effects']['blocks'],'emit'>;
  };
};
export function collapse(world: WorldState, view: View, grip: Awaited<ReturnType<typeof setupGrip>>) {
  const {parts} = world.blueprint;
  const {cuts,remnants,marks,missing,supports} = world;
  const {rubble} = grip;
  const {effects} = view;
  const rest = new Vector3();
  const teardown = world.blueprint.experiment==='teardown';
  let finishCut:ReturnType<typeof beginCut>;
  const models = instances(parts);
  if (teardown && (models.size!==1 || parts.some(p=>!p.grid))) throw new Error('连通实验需要单一共格试件');
  const house = teardown ? [] : parts.filter(p=>!p.grid && !roadside(p.id) && !road(p.id) && !interiorPart(p.id));
  const checkSupport = house.some(foundation);
  const detached = teardown ? undefined : mounts(house);
  const interior = !teardown && parts.some(p=>interiorPart(p.id)) ? interiorSupport(parts) : undefined;
  const buckled=new Map<string,Vector3>();
  const street = teardown ? new Map<string,Part[]>() : assemblies(parts);
  const terrain = teardown ? [] : parts.filter(p=>road(p.id));
  const bases = [...street].filter(([id])=>id.startsWith('prop/')).map(([id,group])=>({
    id, feet:group.filter(b=>b.y-b.height/2<=.19),
  }));
  const changedGroups = new Map<string,Vector3>();
  const changedParts = new Set<string>();
  const removed: Part[] = [];
  let changedStructure=false;
  const frames = new Map<Part, Part[]>();
  for (const p of house) {
    const boxes = openWindows(p);
    if (boxes[0] !== p) frames.set(p,boxes);
  }
  for (const p of parts) if (p.profile) frames.set(p,p.profile);
  const lastImpact = new Map<string,number>();
  let secondary = 0;
  let dirty = false;
  function remove(p: Part) {
    missing.add(p.id);
    changedParts.add(p.id);
    removed.push(p);
    grip.remove(p.id);
    dirty = true;
  }
  function replace(p: Part,boxes: Part[]) {
    if (!boxes.length) return remove(p);
    changedParts.add(p.id);
    grip.replace(p.id,boxes);
  }
  function restore(save: SaveSnapshot | null = null) {
    if (save && world.blueprint.experiment) throw new Error('规则实验仅支持运行时重建');
    finishCut=undefined;
    removed.length=0;
    changedGroups.clear();
    changedStructure=false;
    lastImpact.clear();
    secondary = 0;
    rubble.reset();
    world.reset();
    for (const entry of save?.materialStates ?? []) world.materialStates.set(entry.id,entry.state);
    effects.reset();
    for (const [part,boxes] of frames) remnants.set(part.id,boxes);
    if (save) {
      damage(parts,marks,missing,save.damage);
      for (const {id,...cut} of save.cuts) {
        if (!cuts.has(id)) cuts.set(id,[]);
        cuts.get(id)!.push(cut);
      }
      // 失托之后只切现存盒，按原始网格回放旧切口可能把最后的支点误判为已消失。
      const retainedIds = new Set(save.retained?.map(entry=>entry.id));
      for (const [id,list] of cuts) {
        if (retainedIds.has(id)) continue;
        const part = view.parts.get(id)!;
        const boxes = replayFixed(part,list,frames.get(part));
        if (!boxes.length) missing.add(id);
        remnants.set(id,boxes);
      }
      for (const i of save.failed) {
        supports.failed.add(i);
        if (!save.retained) for (const p of supports.sections[i].members) {
          missing.add(p.id);
          supports.retained.set(p.id,[]);
        }
      }
      for (const {id,boxes} of save.retained ?? []) {
        const p = view.parts.get(id)!;
        const fixed = boxes.map(b=>({...sourceSlice(p,b),x:b.x,y:b.y,z:b.z,width:b.width,height:b.height,depth:b.depth}));
        supports.retained.set(id,fixed);
        remnants.set(id,fixed);
        if (!fixed.length) missing.add(id);
      }
      supports.stress.splice(0,24,...save.stress);
    }
    grip.restore(save?.sign);
    if (save) {
      rubble.reset(save.rubble);
      // 旧版实楼档仍可能有失托的固定盒。仅重算现存余料，已脱落的部分不再释放。
      for (const [id,group] of street) if (group[0].role) releaseGroup(id,rest,group);
      if (interior) releaseInterior(new Set([...missing,...remnants.keys()]));
      if (removed.length) rubble.wakeAt(removed);
    } else for (const [id,group] of models) {
      if (teardown) releaseConnected(group);
      else releaseGroup(id,rest,group);
    }
    removed.length=0;
    changedParts.clear();
    world.refreshSurfaces([...missing,...remnants.keys()]);
    dirty = false;
  }
  function carvePanel(p: Part, cut: Cut, dir:Vector3, eye?:Vector3) {
    if (p.protected) return;
    const list = cuts.get(p.id) ?? [];
    const before = remnants.get(p.id) ?? [p];
    // 旧切口重放会再次包含已脱落的岛。只对上一帧仍在墙上的材料发射、生成刚体。
    const partial = teardown || supports.retained.has(p.id);
    const released = partial || list.some(c=>c.released);
    const present = (x:number,y:number,z:number) => (!released && !p.id.startsWith('shell/')) || before.some(b=>
      2*Math.abs(x-b.x) <= b.width+1e-7 && 2*Math.abs(y-b.y) <= b.height+1e-7 && 2*Math.abs(z-b.z) <= b.depth+1e-7);
    let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
    const carved = carve(p,partial && !cut.thin?[cut]:[...list,cut],.1,(x,y,z,cell)=>{
      if (!present(x,y,z)) return;
      x0=Math.min(x0,x-cell.width/2); x1=Math.max(x1,x+cell.width/2);
      y0=Math.min(y0,y-cell.height/2); y1=Math.max(y1,y+cell.height/2);
      z0=Math.min(z0,z-cell.depth/2); z1=Math.max(z1,z+cell.depth/2);
      effects.blocks.emit(p,cut,dir,x,y,z,{...cell,eye});
    },partial?before:frames.get(p));
    const {fixed:boxes,loose} = p.grid || interiorPart(p.id) || foundation(p) || roadside(p.id) || road(p.id)
      ? {fixed:carved,loose:[]} : separate(p,carved);
    const loss = volume(before) - volume(boxes);
    if (loss < 1e-9) {
      if (cut.thin && cut.single) {
        cuts.set(p.id,[...list,cut]);
        world.fixedChanges?.add(p.id);
        return true;
      }
      return;
    }
    if (world.cutLog) finishCut ??= beginCut(world,'fixed');
    for (const group of loose) {
      const b = group[0];
      if (!present(b.x,b.y,b.z)) continue;
      removed.push(...group);
      if (volume(group) < .004) {
        for (const chip of group) effects.blocks.emit(p,cut,dir,chip.x,chip.y,chip.z);
      } else {
        rubble.spawn(group,0,rest,rest);
      }
    }
    cuts.set(p.id,[...list,loose.length ? {...cut,released:true} : cut]);
    remnants.set(p.id,boxes);
    if (p.grid) changedGroups.set(p.grid.group,dir);
    if (!teardown) {
      if (partial) supports.retained.set(p.id,boxes);
      if (!p.role && !interiorPart(p.id) && structural(p)) changedStructure = true;
      if (roadside(p.id)) changedGroups.set(assemblyId(p.id),dir);
      if (road(p.id)) for (const {id,feet} of bases) {
        if (feet.some(b=>Math.abs(b.x-cut.x)<b.width/2+cut.radius*1.15 &&
            Math.abs(b.z-cut.z)<b.depth/2+cut.radius*1.15)) changedGroups.set(id,dir);
      }
    }
    // 大面板只唤醒切口和失托岛周围的堆叠。整件消失时 remove 会登记完整范围。
    if (boxes.length && x0<=x1) removed.push({...p,x:(x0+x1)/2,y:(y0+y1)/2,z:(z0+z1)/2,
      width:x1-x0,height:y1-y0,depth:z1-z0});
    marks.delete(p.id);
    replace(p,boxes);
    dirty = true;
    return true;
  }
  function apply(event: Mark, dir=new Vector3(0,-1,0), eye?:Vector3) {
    const p = view.parts.get(event.id)!;
    if (missing.has(p.id) || p.protected) return;
    const [x,y,z] = event.point;
    const cut = chiselCut(p,{x,y,z},dir);
    const scale = Math.min(2,Math.max(1,Math.sqrt(event.amount)));
    if (carvePanel(p,{...cut,radius:cut.radius*scale,depth:cut.depth!*scale},dir,eye))
      effects.burst(p,event.point,dir);
  }
  function strike(from: Vector3, dir: Vector3, area: boolean, single = false,
                  hit = resolveTarget(world,rubble,from,dir,area?1:0)) {
    if (!hit?.allowed) return false;
    const {x,y,z} = hit.point;
    const p = view.parts.get(hit.part.id)!;
    const cut = area ? areaCut(p,hit.point) : chiselCut(p,hit.point,dir,single,hit.part);
    const emit:Parameters<typeof rubble.chisel>[3] = (part,c,x,y,z,cell)=>
      effects.blocks.emit(part,c,dir,x,y,z,{...cell,eye:from});
    // 只波及击打前已存在的材料。动态件也以同一世界坐标落点为中心。
    if (area) {
      for (const piece of [...world.debris]) {
        if (hit.kind==='debris' && hit.piece===piece) continue;
        if (piece.worldCenter.distanceTo(hit.point) <= Math.sqrt(piece.radiusSq)+2)
          dirty = rubble.pulse(piece,hit.point,emit) || dirty;
      }
      if (hit.kind!=='blade' && world.sign?.detached) {
        const local = bladeLocal(world,hit.point).point;
        let affected = false;
        carve(bladePart,[areaCut(bladePart,local)],.1,()=>{affected=true;});
        if (affected) dirty = rubble.pulse(grip.fragmentBlade(),hit.point,emit) || dirty;
      }
    }
    if (hit.kind!=='fixed') {
      const piece = hit.kind==='blade' ? grip.fragmentBlade() : hit.piece;
      rubble.chisel({piece,box:hit.part,point:hit.point,distance:hit.distance},dir,area,emit,single);
      dirty = true;
    } else if (!carvePanel(p,cut,dir,from) && !single) {
      carvePanel(p,chiselCut(p,hit.point,dir,true,hit.part),dir,from);
    }
    if (area || (!cut.single && hit.kind==='fixed')) {
      const group = area ? world.surfaceIndex.nearby(hit.point,2) :
        interiorPart(p.id) ? world.surfaceIndex.nearby(hit.point,.6).filter(b=>interiorPart(b.id)) :
        p.grid ? models.get(p.grid.group)! :
        roadside(p.id) ? street.get(assemblyId(p.id))! : road(p.id) ? terrain : house;
      for (const b of group) {
        if ((b===p && hit.kind==='fixed') || b.protected || missing.has(b.id)) continue;
        // 普通锤击只扩展到相接的同类构件，不能隔着橱窗敲碎里面的货物。
        if (!area && !p.grid && !roadside(p.id) && !road(p.id) &&
            (b.kind!==p.kind || (!structural(p) && b.id.split('/').slice(0,-1).join('/')!==p.id.split('/').slice(0,-1).join('/')))) continue;
        const dx = Math.max(0,Math.abs(b.x-x)-b.width/2);
        const dy = Math.max(0,Math.abs(b.y-y)-b.height/2);
        const dz = Math.max(0,Math.abs(b.z-z)-b.depth/2);
        if (dx*dx+dy*dy+dz*dz > (area ? 3.7 : .35)) continue;
        if (area && dy>.32 && ((b.kind==='floor' && p.kind!=='floor') || (road(b.id) && !road(p.id)))) continue;
        const neighbor = area ? areaCut(b,hit.point) : retune(b,cut);
        // 跨到相邻轮廓时要求至少覆盖半格，避免擦到包边就撤下整条布面。
        if (!area && b.profile && Math.sqrt(dx*dx+dy*dy+dz*dz)>neighbor.radius-pitch/2) continue;
        if (dx*dx+dy*dy+dz*dz <= neighbor.radius**2*1.3) carvePanel(b,neighbor,dir,from);
      }
    }
    effects.burst(p,[x,y,z],dir,area,single);
    return true;
  }
  // 每构件取本步最重一击，过滤擦碰与同一落点的接触抖动。
  function crush({id,point,speed,mass}: {id:string;point:[number,number,number];speed:number;mass:number}) {
    const p = view.parts.get(id);
    if (!p || p.protected || missing.has(id) || foundation(p) || road(id) || world.tick - (lastImpact.get(id) ?? -Infinity) < 18) return;
    const energy = .5 * mass * speed * speed;
    const threshold = {glass:45,fabric:30,wood:310,brick:950,concrete:1750,metal:2100}[p.material];
    if (energy < threshold) return;
    lastImpact.set(id,world.tick);
    const [x,y,z] = point;
    const state=world.materialStates.get(id) ?? createMaterialState([p]);
    materialImpact(state,speed,{x,y,z},[p]);
    world.materialStates.set(id,state);
    world.fixedChanges?.add(id);
    const direction = new Vector3(p.x-x,p.y-y,p.z-z).normalize();
    const cut = chiselCut(p,{x,y,z},direction);
    const scale = Math.min(2.5,Math.sqrt(energy/threshold));
    if (!carvePanel(p,{...cut,radius:cut.radius*scale,depth:cut.depth!*scale},direction)) return;
    secondary++;
    return true;
  }
  function release() {
    const falling = unsupported(house,missing,remnants);
    for (const {part,boxes} of falling) {
      const before = remnants.get(part.id) ?? [part];
      const keep = before.filter(b=>!boxes.includes(b));
      supports.retained.set(part.id,keep);
      supports.failed.add(cell(part));
      remnants.set(part.id,keep);
      replace(part,keep);
      removed.push(...boxes);
    }
    // 所有失托的固定盒先撤走。没有人为的外抛和初始自旋。
    for (const {boxes} of falling) rubble.spawn(boxes,0,rest,rest);
  }
  function dropAttachments() {
    if (!detached) return;
    for (const p of detached(missing,remnants,changedParts)) {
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
  function takeLoose(members:Part[],loose:Set<Part>) {
    for (const p of members) {
      if (missing.has(p.id)) continue;
      const before = remnants.get(p.id) ?? [p];
      const keep = before.filter(b=>!loose.has(b));
      if (keep.length === before.length) continue;
      if (!teardown) supports.retained.set(p.id,keep);
      remnants.set(p.id,keep);
      replace(p,keep);
    }
  }
  function releaseConnected(members:Part[]) {
    // 同一格系的余料只认共面连接和显式锚点。整组撤出静态碰撞后原位释放。
    const current=members.flatMap(p=>missing.has(p.id)?[]:remnants.get(p.id)??[p]);
    const groups=unsupportedComponents(current);
    if (!groups.length) return;
    const loose=new Set(groups.flat());
    removed.push(...loose);
    takeLoose(members,loose);
    for (const boxes of groups) rubble.spawn(boxes,0,rest,rest);
  }
  function releaseGroup(id: string,dir:Vector3,members:Part[]) {
    const building=members[0].role!==undefined;
    const load = building ? world.updateLoad(id,members) : undefined;
    const instability = load && failure(members,load);
    const current = load ? [...load.failed] :
      members.flatMap(p=>missing.has(p.id) ? [] : remnants.get(p.id) ?? [p]);
    const groups = instability ? fractureFrame(instability.loose) : building ? clusters(current).flatMap(wallBays) :
      members[0].grid ? unsupportedComponents(current) : unanchored(id,current,terrain.length ? b=>{
      const bottom = b.y-b.height/2;
      for (const dx of [-.47,0,.47]) for (const dz of [-.47,0,.47])
        if (world.ground(b.x+dx*b.width,b.z+dz*b.depth) >= bottom-.04) return true;
      return false;
    } : undefined);
    if (!groups.length) return;
    if (instability && instability.sway.lengthSq()) buckled.set(id,instability.sway);
    const loose = new Set(instability?.loose ?? (building ? current : groups.flat()));
    if (building) removed.push(...loose);
    takeLoose(members,loose);
    // 先撤掉所有静态碰撞体，再按连通组创建刚体，保留每块的材质和局部位置。
    for (const boxes of groups) {
      if (instability) {
        const {velocity,spin}=recoil(boxes,instability);
        rubble.spawn(boxes,0,velocity,spin,undefined,undefined,true);
      } else if (id.startsWith('prop/tree:') || id.startsWith('prop/pole:')) {
        const push = new Vector3(dir.x,0,dir.z).multiplyScalar(1.3);
        const spin = new Vector3(push.z,0,-push.x).multiplyScalar(.46);
        rubble.spawn(boxes,0,push,spin);
      } else rubble.spawn(boxes,0,rest,rest);
    }
    if (building) world.updateLoad(id,members);
  }
  function releaseInterior(changed:Iterable<string>) {
    if (!interior) {buckled.clear();return;}
    const groups=interior(changed,missing,remnants);
    const loose=new Set(groups.flat());
    // 先撤掉同一步失托的全部静态盒。同编号有支撑的余料仍可继续受击。
    for (const id of new Set([...loose].map(b=>b.id))) {
      const p=view.parts.get(id)!;
      const keep=(remnants.get(id)??[p]).filter(b=>!loose.has(b));
      supports.retained.set(id,keep);
      remnants.set(id,keep);
      replace(p,keep);
    }
    for (const group of groups) {
      removed.push(...group);
      // 整楼受压失稳时，失托的轻质隔墙不能像一排新柱子一样顶住上下楼板。
      const sway=buckled.get('front/'+group[0].id.split('/')[1]);
      if (!sway || !group.some(p=>p.kind==='wall' && p.height>2)) {
        rubble.spawn(group,0,rest,rest);
        continue;
      }
      const low=Math.min(...group.map(p=>p.y-p.height/2)),high=Math.max(...group.map(p=>p.y+p.height/2));
      const mid=(low+high)/2;
      for (const pieces of cutGroups(group,'y',mid)) {
        const wall=pieces[0];
        const normal=wall.width>wall.depth ? new Vector3(0,0,1) : new Vector3(1,0,0);
        const bend=(wall.y<mid?1:-1)*Math.sign(normal.dot(sway)||1)*sway.length();
        const spin=new Vector3(normal.z,0,-normal.x).multiplyScalar(3*bend);
        rubble.spawn(pieces,0,rest,spin,undefined,undefined,true);
      }
    }
    buckled.clear();
  }
  function step() {
    if (!dirty) return false;
    if (teardown) {
      for (const id of changedGroups.keys()) releaseConnected(models.get(id)!);
    } else {
      if (checkSupport && changedStructure) release();
      if (removed.some(p=>!p.grid && !roadside(p.id) && !road(p.id) && !interiorPart(p.id))) dropAttachments();
      for (const [id,dir] of changedGroups) releaseGroup(id,dir,models.get(id) ?? street.get(id)!);
      releaseInterior(changedParts);
    }
    changedGroups.clear();
    changedStructure = false;
    if (removed.length && world.debris.size) rubble.wakeAt(removed);
    removed.length=0;
    if (changedParts.size) world.refreshSurfaces(changedParts);
    finishCut?.();
    finishCut=undefined;
    changedParts.clear();
    dirty = false;
    return true;
  }
  return {strike, apply, crush, step,restore, get secondary() {return secondary;}};
}
