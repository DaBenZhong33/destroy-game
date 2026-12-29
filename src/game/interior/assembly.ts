import type {Part} from '../engine/types.ts';
import {assemblies} from '../destruction/assemblies.ts';
import {structureRecord} from '../city/structureRecord.ts';
import type {Building, StreetScene} from '../city/types.ts';
import type {SamplePlan} from '../city/sample.ts';
import {generateFloor,type InteriorRecord} from './plan.ts';

export type InteriorFloor=ReturnType<typeof generateFloor>;
export type InteriorBundle={records:InteriorRecord[];floors:InteriorFloor[];parts:Part[]};

function evidence(plan:SamplePlan) {
  return plan.record.faces.map(face=>({
    face:face.id,
    value:face.shops.value,
    method:face.shops.method ?? 'unknown',
  }));
}

export function buildInteriorPlans(records:readonly InteriorRecord[]):InteriorBundle {
  const sorted=[...records].sort((a,b)=>a.id.localeCompare(b.id,'en'));
  const floors=sorted.flatMap(record=>record.stories.map(story=>generateFloor(record,story.level)))
    .sort((a,b)=>a.building.localeCompare(b.building,'en') || a.level-b.level);
  const parts=floors.flatMap(floor=>floor.parts);
  if (new Set(parts.map(part=>part.id)).size!==parts.length) throw new Error('室内部件编号重复');
  return {records:[...sorted],floors,parts};
}

export function buildSampleInteriors(buildings:readonly Building[],plans:ReadonlyMap<string,SamplePlan>,frontage:readonly Part[],layout?:StreetScene) {
  const groups=assemblies(frontage);
  const records=buildings.flatMap(building=>{
    const plan=plans.get(building.id);
    if (!plan) return [];
    const group=groups.get('front/'+building.id);
    if (!group?.length) throw new Error('实楼缺少立面部件 '+building.id);
    const record=structureRecord(building,plan,group,layout);
    return [{...record,shopEvidence:evidence(plan)}];
  });
  if (records.length!==plans.size) throw new Error('室内档案未覆盖全部实楼');
  const bundle=buildInteriorPlans(records);
  // 家具和装修分件属于 NYC-038。当前正式样本只装配墙体、楼板和踏步，
  // 保留完整楼层计划供 NYC-036 和 NYC-037 验收，避免提前扩大运行时碰撞与渲染负载。
  return {...bundle,parts:bundle.parts.filter(part=>part.kind==='wall'||part.kind==='floor'||part.kind==='step')};
}
