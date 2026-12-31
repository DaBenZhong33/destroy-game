import type { City, Obstacle } from '../city/types.ts';
import { spawn } from '../gameplay/walk.ts';
import type {Player} from '../gameplay/walk.ts';
import type { Mark } from '../destruction/damage.ts';
import type { SignPose } from '../physics/sign.ts';
import type { ApartmentPart } from './apartment.ts';
import { connections, Supports, type Sections } from '../destruction/structure.ts';
import type { Cut } from '../destruction/fracture.ts';
import type { Debris, VisibleDebris } from '../physics/rubble.ts';
import { roadside, road, bedrock, assemblies, traceBuilding } from '../destruction/assemblies.ts';
import {SurfaceIndex} from './surfaces.ts';
import type {MaterialState} from '../destruction/materialRules.ts';
import type {CutRecord} from '../destruction/cutRecord.ts';

export type EntityId = `${'building' | 'sidewalk' | 'curb' | 'street'}:${string}`;
export type ExperimentRule = 'teardown' | 'legacy';
export interface WorldBlueprint {
  readonly experiment?: ExperimentRule;
  readonly yard?: {limit:number;home:Player};
  readonly city: City;
  readonly objects: Obstacle[];
  readonly entities: readonly EntityId[];
  readonly parts: readonly ApartmentPart[];
  readonly sections: Sections;
}

function freeze<T>(node: T): T {
  if (node && typeof node === 'object' && !Object.isFrozen(node)) {
    for (const child of Object.values(node)) freeze(child);
    Object.freeze(node);
  }
  return node;
}

export function blueprint(city: City, objects: Obstacle[], parts: ApartmentPart[] = [], yard?:WorldBlueprint['yard'],
                          experiment?:ExperimentRule): WorldBlueprint {
  const entities: EntityId[] = [];
  for (const b of city.buildings) entities.push(`building:${b.id}`);
  for (const s of city.sidewalks) entities.push(`sidewalk:${s.id}`);
  for (const c of city.curbs) entities.push(`curb:${c.id}`);
  for (const o of objects) entities.push(`street:${o.id}`);
  if (new Set(entities).size !== entities.length) throw new Error('重复场景编号');
  if (new Set(parts.map(p => p.id)).size !== parts.length) throw new Error('重复部件编号');
  const sections = experiment==='teardown' ? [] :
    connections(parts.filter(p=>!p.grid && !roadside(p.id) && !road(p.id)));
  return freeze({ city, objects, parts, yard, sections, entities: entities.sort(), experiment });
}

export type VisibleWorld = WorldState<VisibleDebris>;

export class WorldState<D extends VisibleDebris = Debris> {
  sign!: SignPose;
  readonly marks = new Map<string, Mark>();
  readonly missing = new Set<string>();
  readonly cuts = new Map<string, Cut[]>();
  readonly remnants = new Map<string, ApartmentPart[]>();
  readonly supports: Supports;
  readonly buildingLoads = new Map<string,ReturnType<typeof traceBuilding>>();
  readonly debris = new Set<D>();
  readonly materialStates = new Map<string,MaterialState>();
  readonly cutLog?: CutRecord[];
  // 仅跨线程投影订阅。合并多个物理步时，每个固定件只需发送最终状态。
  fixedChanges?: Set<string>;
  surfaces: readonly ApartmentPart[];
  readonly surfaceIndex: SurfaceIndex;
  surfaceRevision = 0;
  meshMs = 0;
  readonly player = spawn();
  tick = 0;
  generation = 0;
  readonly blueprint: WorldBlueprint;
  private readonly terrain = new Map<number,ApartmentPart[]>();
  private readonly revisions = new Map<EntityId, number>();

  constructor(initial: WorldBlueprint,withLoads=true) {
    this.blueprint = initial;
    if (initial.experiment) this.cutLog = [];
    this.home();
    this.supports = new Supports(initial.sections);
    this.surfaces = initial.parts;
    this.surfaceIndex = new SurfaceIndex(initial.parts,this.missing,this.remnants);
    if (withLoads && initial.experiment!=='teardown') this.rebuildLoads();
    for (const p of initial.parts) {
      if (!road(p.id) && p.kind!=='floor' && p.kind!=='step' && !p.id.startsWith('shell/threshold')) continue;
      for (let i=Math.floor(p.x-p.width/2);i<=p.x+p.width/2;i++) {
        for (let j=Math.floor(p.z-p.depth/2);j<=p.z+p.depth/2;j++) {
          const key = i*256+j;
          if (!this.terrain.has(key)) this.terrain.set(key,[]);
          this.terrain.get(key)!.push(p);
        }
      }
    }
  }
  rebuildLoads() {
    this.buildingLoads.clear();
    if (!this.blueprint.parts.some(p=>p.role)) return;
    for (const [id,group] of assemblies(this.blueprint.parts)) {
      if (group[0].role) this.updateLoad(id,group);
    }
  }
  updateLoad(id:string,group:ApartmentPart[]) {
    const current=group.flatMap(p=>this.missing.has(p.id)?[]:this.remnants.get(p.id)??p.profile??[p]);
    const result=traceBuilding(id,current);
    this.buildingLoads.set(id,result);
    return result;
  }
  // 无高度参数时只查路面支撑；散块则从上一步的位置沿运动方向查找最近的朝向面。
  ground(x:number,z:number,ceiling?:number,rising=false) {
    const local = this.terrain.get(Math.floor(x)*256+Math.floor(z));
    if (!local) return rising ? Infinity : 0;
    let y = rising ? Infinity : bedrock;
    for (const p of local) {
      if (ceiling===undefined && !road(p.id) && !p.id.startsWith('120/slab/ground') && p.role!=='ground') continue;
      if (Math.abs(p.x-x)>p.width/2+1e-6 || Math.abs(p.z-z)>p.depth/2+1e-6) continue;
      if (ceiling!==undefined && (rising ? p.y+p.height/2<ceiling : p.y-p.height/2>ceiling)) continue;
      if (this.missing.has(p.id)) continue;
      const boxes = this.remnants.get(p.id);
      for (let i=0;i<(boxes?.length ?? 1);i++) {
        const b = boxes ? boxes[i] : p;
        if (boxes && (Math.abs(b.x-x)>b.width/2+1e-6 || Math.abs(b.z-z)>b.depth/2+1e-6)) continue;
        if (rising) {
          const underside = b.y-b.height/2;
          if (underside >= ceiling!-1e-6 && underside<y) y=underside;
        } else {
          const top = b.y+b.height/2;
          if (top <= (ceiling ?? Infinity)+1e-6 && top>y) y=top;
        }
      }
    }
    return y;
  }
  change(id: EntityId) {
    this.revisions.set(id, (this.revisions.get(id) ?? 0) + 1);
  }
  ticket(id: EntityId) {
    const generation = this.generation, version = this.revisions.get(id);
    return () => generation === this.generation && this.revisions.get(id) === version;
  }
  home() {
    Object.assign(this.player, this.blueprint.yard?.home ?? spawn());
  }
  refreshSurfaces(ids:Iterable<string>) {
    this.surfaceRevision++;
    if (this.fixedChanges) {
      ids = Array.from(ids);
      for (const id of ids) this.fixedChanges.add(id);
    }
    this.surfaceIndex.invalidate(ids);
    this.surfaces=this.surfaceIndex.snapshot();
  }
  reset(withLoads=true) {
    this.fixedChanges?.clear();
    if (this.cutLog) this.cutLog.length=0;
    this.surfaceIndex.invalidate(this.missing);
    this.surfaceIndex.invalidate(this.remnants.keys());
    this.marks.clear();
    this.materialStates.clear();
    this.missing.clear();
    this.cuts.clear();
    this.remnants.clear();
    this.supports.reset();
    if (withLoads && this.blueprint.experiment!=='teardown') this.rebuildLoads();
    this.surfaces = this.blueprint.parts;
    this.generation++;
    this.tick = 0;
    this.revisions.clear();
    this.home();
  }
}
