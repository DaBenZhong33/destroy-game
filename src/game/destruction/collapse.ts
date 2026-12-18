import {Vector3} from 'three/webgpu';
import type {WorldState} from '../world/state.ts';
import type {projection} from '../rendering/changes.ts';
import type {setupGrip} from '../gameplay/grab.ts';
import type {ApartmentPart as Part} from '../world/apartment.ts';
import type {SaveSnapshot} from '../persistence/snapshot.ts';
import {cast, damage, hardness, type Mark} from './damage.ts';
import {carve, chiselCut, type Cut} from './fracture.ts';
import {connected, separate} from './connectivity.ts';
import {openWindows} from '../world/windows.ts';
import {cell, foundation, structural} from './structure.ts';

const volume = (parts: Part[]) => parts.reduce((v,p) => v+p.width*p.height*p.depth,0);
export function collapse(world: WorldState, view: ReturnType<typeof projection>, grip: Awaited<ReturnType<typeof setupGrip>>) {
  const {parts} = world.blueprint;
  const {cuts,remnants,marks,missing,supports} = world;
  const {rubble} = grip;
  const {effects} = view;
  const frames = new Map<Part, Part[]>();
  for (const p of parts) {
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
    grip.remove(p.id);
    dirty = true;
  }
  function restore(save: SaveSnapshot | null) {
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
        for (const p of supports.sections[i].members) missing.add(p.id);
      }
      supports.stress.splice(0,24,...save.stress);
    }
    grip.restore(save?.sign);
    if (save) rubble.reset(save.rubble);
    refresh();
  }
  function carvePanel(p: Part, cut: Cut, dir:Vector3, eye?:Vector3) {
    const list = cuts.get(p.id) ?? [];
    const before = remnants.get(p.id) ?? [p];
    // 旧切口重放会再次包含已脱落的岛。只对上一帧仍在墙上的材料发射、生成刚体。
    const released = list.some(c=>c.released);
    const present = (x:number,y:number,z:number) => (!released && !p.id.startsWith('shell/')) || before.some(b=>
      2*Math.abs(x-b.x) <= b.width+1e-7 && 2*Math.abs(y-b.y) <= b.height+1e-7 && 2*Math.abs(z-b.z) <= b.depth+1e-7);
    const carved = carve(p,[...list,cut],.1,(x,y,z,cell)=>{
      if (present(x,y,z)) effects.blocks.emit(p,cut,dir,x,y,z,{...cell,eye});
    }).flatMap(openWindows);
    const {fixed:boxes,loose} = foundation(p) ? {fixed:carved,loose:[]} : separate(p,carved);
    const loss = volume(before) - volume(boxes);
    if (loss < .00001) return;
    for (const group of loose) {
      const b = group[0];
      if (!present(b.x,b.y,b.z)) continue;
      if (volume(group) < .004 || world.debris.size >= 490) {
        for (const chip of group) effects.blocks.emit(p,cut,dir,chip.x,chip.y,chip.z);
      } else {
        rubble.spawn(group,0,dir.clone().multiplyScalar(1.8),{x:dir.z*2,y:.35,z:-dir.x*2});
      }
    }
    cuts.set(p.id,[...list,loose.length ? {...cut,released:true} : cut]);
    remnants.set(p.id,boxes);
    marks.delete(p.id);
    if (!boxes.length) remove(p);
    else grip.replace(p.id,boxes);
    if (!foundation(p) && p.kind!=='step') {
      // 开窗后的窄墙垛按原本的净截面承载，不把窗洞本身计入玩家损伤。
      const frame = frames.get(p);
      const factor = frame ? Math.min(1.8,p.width*p.height*p.depth/volume(frame)) : 1;
      supports.weaken(cell(p),loss/Math.min(p.width,p.height,p.depth)*.147*factor);
    }
    if (p.kind==='step') {
      for (const rail of parts) {
        if (rail.kind!=='rail' || missing.has(rail.id) || !rail.id.startsWith(p.id+'/')) continue;
        if (boxes.some(b=>Math.abs(b.x-rail.x)<=b.width/2 && b.y+b.height/2>=p.y+p.height/2-.01)) continue;
        remove(rail);
        marks.set(rail.id,{id:rail.id,amount:hardness[rail.material],point:[rail.x,rail.y,rail.z]});
        rubble.spawn([rail],0,{x:dir.x,y:.5,z:dir.z},{x:2,y:1,z:-2});
      }
    }
    dirty = true;
  }
  function apply(event: Mark, dir=new Vector3(0,-1,0), eye?:Vector3) {
    const p = view.parts.get(event.id)!;
    if (missing.has(p.id)) return;
    if (structural(p)) {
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
        effects.burst(p,event.point);
      } else if (p.material==='glass') effects.tapGlass();
      else effects.burst(p,event.point,dir);
    }
    dirty = true;
  }
  function strike(from: Vector3, dir: Vector3, area: boolean) {
    const range = area ? 8 : 3;
    const hit = cast(world.surfaces,missing,from,dir,range);
    const loose = rubble.hit(from,dir,hit?.distance ?? range);
    if (loose) {
      effects.burst(loose.piece.boxes[0],loose.point.toArray(),dir,area);
      rubble.chisel(loose,dir,area,(part,cut,x,y,z,cell)=>effects.blocks.emit(part,cut,dir,x,y,z,{...cell,eye:from}));
      dirty = true;
      return true;
    }
    if (!hit) return false;
    const {x,y,z} = hit.point;
    const p = hit.part;
    if (!area) {
      apply({id:p.id,amount:1,point:[x,y,z]},dir,from);
      return true;
    }
    const cut = {x,y,z,radius:1.16};
    const prior = [...supports.stress];
    for (const b of parts) {
      if (missing.has(b.id)) continue;
      const dx = Math.max(0,Math.abs(b.x-x)-b.width/2);
      const dy = Math.max(0,Math.abs(b.y-y)-b.height/2);
      const dz = Math.max(0,Math.abs(b.z-z)-b.depth/2);
      const dist = Math.hypot(dx,dy,dz);
      if (dist > 1.32) continue;
      if (structural(b)) {
        if (b.kind === 'floor' && p.kind !== 'floor' && dy > .32) continue;
        carvePanel(b,cut,dir,from);
      } else if (dist < 1.08) {
        const trim = b.id.startsWith('decor/') || b.id.startsWith('shell/window/');
        const amount = trim && dist<.78 ? hardness[b.material] : Math.max(1,4.5-2.4*dist);
        apply({id:b.id,amount,point:[
          b.x+Math.max(-b.width/2,Math.min(b.width/2,x-b.x)),
          b.y+Math.max(-b.height/2,Math.min(b.height/2,y-b.y)),
          b.z+Math.max(-b.depth/2,Math.min(b.depth/2,z-b.z)),
        ]});
      }
    }
    // 多块墙在角部相交，单次脉冲仍保留至少一条承重连接。
    for (const [i,value] of prior.entries()) supports.stress[i]=Math.min(supports.stress[i],value+.8);
    if (structural(p)) {
      effects.burst(p,[x,y,z],dir,true);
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
    if (!p || missing.has(id) || foundation(p) || world.tick - (lastImpact.get(id) ?? -Infinity) < 18) return;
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
  function step(dt: number) {
    for (const s of supports.advance(dt)) {
      const groups = new Map<string, Part[]>();
      for (const p of s.members) {
        if (missing.has(p.id)) continue;
        remove(p);
        if (p.material === 'glass') {
          marks.set(p.id,{id:p.id,point:[p.x,p.y,p.z],amount:hardness.glass});
          effects.burst(p,[p.x,p.y,p.z]);
          continue;
        }
        const key = p.id.startsWith('decor/') ? 'trim/'+Math.floor(p.x/1.8)+'/'+Math.floor(p.y/1.6)+'/'+Math.floor(p.z/1.8) :
          p.id.startsWith('shell/window/') ? p.id.slice(0,p.id.lastIndexOf('/')) :
          structural(p) ? p.id : p.id.startsWith('120/stair/') ?
          'stairs'+Math.floor(p.z/1.45) : p.id.split('/').slice(0,3).join('/');
        if (!groups.has(key)) groups.set(key,[]);
        groups.get(key)!.push(...remnants.get(p.id) ?? [p]);
      }
      if (s.i === 3 || s.i === 15) grip.unmount();
      for (const boxes of groups.values()) {
        const p = boxes[0];
        const phase = p.x*11 + p.z*3 + p.y*17;
        const dx = s.dx*.36 + (p.x+15.15)*.34 + Math.cos(phase)*.92;
        const dz = s.dz*.42 + (p.z-13.7)*.46 + Math.sin(phase)*.81;
        const vx = Math.max(-3.2,Math.min(3.2,dx)), vz = Math.max(-3.4,Math.min(3.4,dz));
        for (const group of structural(p) ? connected(boxes) : [boxes]) {
          rubble.spawn(group,0,{x:vx,y:-.38,z:vz},{x:vz*.79,y:Math.sin(phase)*.9,z:-vx*.82});
        }
        if (structural(p)) effects.burst(p,[p.x,p.y,p.z]);
      }
    }
    if (!dirty) return false;
    refresh();
    return true;
  }
  return {strike, apply, crush, step,restore, get secondary() {return secondary;}};
}
