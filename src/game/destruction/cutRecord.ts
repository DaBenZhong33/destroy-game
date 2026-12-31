import {occupancy} from '../engine/occupancy.ts';
import type {Part} from '../engine/types.ts';
import type {WorldState, ExperimentRule} from '../world/state.ts';
import {connected} from './connectivity.ts';

type Counts = {voxels:number; fixed:number; components:number; bodies:number};
export type CutRecord = {
  rule:ExperimentRule;
  tick:number;
  source:'fixed' | number;
  before:Counts;
  after:Counts;
  removed:number;
  edits:{id:string; before:number; after:number}[];
  detached:{serial:number; voxels:number}[];
};

// 试架的静态格共用一个坐标系。不同刚体即使在原坐标上贴合也不能重新连接。
function measure(world:WorldState) {
  const parts = new Map<string,number>();
  const loose = new Map<number,number>();
  const counts:Counts = {voxels:0,fixed:0,components:0,bodies:0};
  function body(boxes:Part[]) {
    if (!boxes.length) return 0;
    counts.bodies++;
    counts.components+=connected(boxes).length;
    let total=0;
    for (const box of boxes) {
      const cells=occupancy(box).count;
      parts.set(box.id,(parts.get(box.id)??0)+cells);
      total+=cells;
    }
    counts.voxels+=total;
    return total;
  }
  counts.fixed=body(world.blueprint.parts.flatMap(p=>world.missing.has(p.id)?[]:world.remnants.get(p.id)??[p]));
  for (const d of world.debris) loose.set(d.serial,body(d.boxes));
  return {counts,parts,loose};
}

// 一次范围切削先改完命中的全部材料，再统一脱离。按原编号合计所有权转移前后的实际余量。
export function beginCut(world:WorldState,source:CutRecord['source']) {
  const rule=world.blueprint.experiment, log=world.cutLog;
  if (!rule || !log) return;
  const before=measure(world);
  return () => {
    const after=measure(world);
    const edits:CutRecord['edits']=[];
    for (const [id,n] of before.parts) {
      const remaining=after.parts.get(id)??0;
      if (remaining!==n) edits.push({id,before:n,after:remaining});
    }
    const detached:CutRecord['detached']=[];
    if (source==='fixed') for (const [serial,voxels] of after.loose) {
      if (!before.loose.has(serial)) detached.push({serial,voxels});
    }
    log.push({rule,tick:world.tick,source,before:before.counts,after:after.counts,
      removed:before.counts.voxels-after.counts.voxels,edits,detached});
  };
}
