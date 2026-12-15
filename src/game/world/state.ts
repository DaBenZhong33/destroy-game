import type { City, Obstacle } from '../city/types.ts';
import { spawn } from '../gameplay/walk.ts';
import type { Mark } from '../destruction/damage.ts';
import type { SignPose } from '../physics/sign.ts';
import type { ApartmentPart } from './apartment.ts';
import { connections, Supports, type Sections } from '../destruction/structure.ts';
import type { Cut } from '../destruction/fracture.ts';
import type { Debris } from '../physics/rubble.ts';

export type EntityId = `${'building' | 'sidewalk' | 'curb' | 'street'}:${string}`;
export interface WorldBlueprint {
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

export function blueprint(city: City, objects: Obstacle[], parts: ApartmentPart[] = []): WorldBlueprint {
  const entities: EntityId[] = [];
  for (const b of city.buildings) entities.push(`building:${b.id}`);
  for (const s of city.sidewalks) entities.push(`sidewalk:${s.id}`);
  for (const c of city.curbs) entities.push(`curb:${c.id}`);
  for (const o of objects) entities.push(`street:${o.id}`);
  if (new Set(entities).size !== entities.length) throw new Error('重复场景编号');
  if (new Set(parts.map(p => p.id)).size !== parts.length) throw new Error('重复部件编号');
  return freeze({ city, objects, parts, sections: connections(parts), entities: entities.sort() });
}

export class WorldState {
  sign!: SignPose;
  readonly marks = new Map<string, Mark>();
  readonly missing = new Set<string>();
  readonly cuts = new Map<string, Cut[]>();
  readonly remnants = new Map<string, ApartmentPart[]>();
  readonly supports: Supports;
  readonly debris = new Set<Debris>();
  surfaces: readonly ApartmentPart[];
  meshMs = 0;
  readonly player = spawn();
  tick = 0;
  generation = 0;
  readonly blueprint: WorldBlueprint;
  private readonly revisions = new Map<EntityId, number>();

  constructor(initial: WorldBlueprint) {
    this.blueprint = initial;
    this.supports = new Supports(initial.sections);
    this.surfaces = initial.parts;
  }
  change(id: EntityId) {
    this.revisions.set(id, (this.revisions.get(id) ?? 0) + 1);
  }
  ticket(id: EntityId) {
    const generation = this.generation, version = this.revisions.get(id);
    return () => generation === this.generation && this.revisions.get(id) === version;
  }
  home() {
    Object.assign(this.player, spawn());
  }
  reset() {
    this.marks.clear();
    this.missing.clear();
    this.cuts.clear();
    this.remnants.clear();
    this.supports.reset();
    this.surfaces = this.blueprint.parts;
    this.generation++;
    this.tick = 0;
    this.revisions.clear();
    this.home();
  }
}
