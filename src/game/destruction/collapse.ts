import type {Vector3} from 'three/webgpu';
import type {WorldState} from '../world/state.ts';
import type {projection} from '../rendering/changes.ts';
import type {setupGrip} from '../gameplay/grab.ts';
import type {ApartmentPart as Part} from '../world/apartment.ts';
import type {SaveSnapshot} from '../persistence/snapshot.ts';
import {cast, damage, hardness, type Mark} from './damage.ts';
import {carve, type Cut} from './fracture.ts';
import {cell, foundation, structural} from './structure.ts';

const volume = (parts: Part[]) => parts.reduce((v,p) => v+p.width*p.height*p.depth,0);
export function collapse(world: WorldState, view: ReturnType<typeof projection>, grip: Awaited<ReturnType<typeof setupGrip>>) {
  const {parts} = world.blueprint;
  const {cuts,remnants,marks,missing,supports} = world;
  const {rubble} = grip;
  const {effects} = view;
  let dirty = false;
  function refresh() {
    world.surfaces = parts.flatMap(p => missing.has(p.id) ? [] : remnants.get(p.id) ?? [p]);
    dirty = false;
  }
  function remove(p: Part) {
    missing.add(p.id);
    grip.remove(p.id);
    effects.clear(p.id);
    dirty = true;
  }
  function restore(save: SaveSnapshot | null) {
    rubble.reset();
    world.reset();
    effects.reset();
    if (save) {
      damage(parts,marks,missing,save.damage);
      for (const {id,...cut} of save.cuts) {
        if (!cuts.has(id)) cuts.set(id,[]);
        cuts.get(id)!.push(cut);
      }
      for (const [id,list] of cuts) {
        const boxes = carve(view.parts.get(id)!,list);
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
    for (const [id,boxes] of remnants) if (!missing.has(id)) grip.replace(id,boxes);
    if (save) rubble.reset(save.rubble);
    for (const id of marks.keys()) view.mark(id);
    refresh();
  }
  function carvePanel(p: Part, cut: Cut) {
    const list = cuts.get(p.id) ?? [];
    const before = remnants.get(p.id) ?? [p];
    const boxes = carve(p,[...list,cut]);
    const loss = volume(before) - volume(boxes);
    if (loss < .00001) return;
    cuts.set(p.id,[...list,cut]);
    remnants.set(p.id,boxes);
    marks.delete(p.id);
    effects.clear(p.id);
    if (!boxes.length) remove(p);
    else grip.replace(p.id,boxes);
    if (!foundation(p)) supports.weaken(cell(p),loss/Math.min(p.width,p.height,p.depth)*.147);
    dirty = true;
  }
  function apply(event: Mark) {
    const p = view.parts.get(event.id)!;
    if (missing.has(p.id)) return;
    if (structural(p)) {
      const last = marks.get(p.id);
      const [x,y,z] = event.point;
      const same = last && Math.hypot(last.point[0]-x,last.point[1]-y,last.point[2]-z)<.45;
      const amount = event.amount + (same ? last.amount : 0);
      if (amount >= hardness[p.material]) {
        carvePanel(p,{x,y,z,radius:.51});
        effects.burst(p,event.point);
        return;
      }
      marks.set(p.id,{...event,amount});
    } else {
      damage(parts,marks,missing,[event]);
      if (missing.has(p.id)) {
        remove(p);
        effects.burst(p,event.point);
      }
    }
    view.mark(p.id);
    dirty = true;
  }
  function strike(from: Vector3, dir: Vector3, area: boolean) {
    const range = area ? 8 : 3;
    const hit = cast(world.surfaces,missing,from,dir,range);
    const loose = rubble.hit(from,dir,hit?.distance ?? range);
    if (loose) {
      effects.burst(loose.piece.boxes[0],loose.point.toArray());
      rubble.split(loose.piece,true);
      dirty = true;
      return;
    }
    if (!hit) return;
    const {x,y,z} = hit.point;
    const p = hit.part;
    if (!area) return apply({id:p.id,amount:1,point:[x,y,z]});
    const cut = {x,y,z,radius:1.16};
    for (const b of parts) {
      if (missing.has(b.id)) continue;
      const dx = Math.max(0,Math.abs(b.x-x)-b.width/2);
      const dy = Math.max(0,Math.abs(b.y-y)-b.height/2);
      const dz = Math.max(0,Math.abs(b.z-z)-b.depth/2);
      const dist = Math.hypot(dx,dy,dz);
      if (dist > 1.32) continue;
      if (structural(b)) {
        if (b.kind === 'floor' && p.kind !== 'floor' && dy > .32) continue;
        carvePanel(b,cut);
      } else if (dist < 1.08) {
        apply({id:b.id,amount:Math.max(1,4.5-2.4*dist),point:[x,y,z]});
      }
    }
    if (structural(p)) {
      effects.burst(p,[x,y,z]);
      for (let i=0;i<4 && world.debris.size < 250;i++) {
        const a = i*1.71 + x, dx = Math.cos(a)*.48, dy = Math.sin(a)*.48;
        const chip = {...p, width:.27+.19*Math.abs(dx),height:.16+.3*Math.abs(dy),depth:.19,
          x:x+dx-dir.x*.31,y:y+dy-dir.y*.31,z:z-dir.z*.31};
        rubble.spawn([chip],4,{x:dx*5-dir.x*2,y:1.7+dy*3,z:dy*4-dir.z*2},{x:a,y:3,z:5});
      }
    }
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
        const key = structural(p) ? p.id : p.id.startsWith('120/stair/') ?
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
        rubble.spawn(boxes,0,{x:vx,y:-.38,z:vz},{x:vz*.79,y:Math.sin(phase)*.9,z:-vx*.82});
        if (structural(p)) effects.burst(p,[p.x,p.y,p.z]);
      }
    }
    if (!dirty) return false;
    refresh();
    return true;
  }
  return {strike, apply, step,restore};
}
