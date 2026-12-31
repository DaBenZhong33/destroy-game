import {occupancy} from '../engine/occupancy.ts';
import type {Part} from '../engine/types.ts';
import type {WorldState, ExperimentRule} from '../world/state.ts';
import {connected} from './connectivity.ts';

type Counts = {voxels:number; fixed:number; components:number; bodies:number};
type Source = 'fixed' | number;
export type CutRecord = {
  rule:ExperimentRule;
  tick:number;
  source:Source;
  before:Counts;
  after:Counts;
  shape:{before:Counts; after:Counts};
  removed:number;
  edits:{id:string; before:number; after:number}[];
  detached:{serial:number; voxels:number}[];
};

// 试架的静态格共用一个坐标系。不同刚体即使在原坐标上贴合也不能重新连接。
function measure(world:WorldState,source:Source,previous?:Set<number>) {
  const parts = new Map<string,number>();
  const loose = new Set<number>();
  const detached:CutRecord['detached']=[];
  const counts:Counts = {voxels:0,fixed:0,components:0,bodies:0};
  const shape={...counts};
  function body(owner:Source,boxes:Part[]) {
    if (!boxes.length) return;
    // 仅计入原体和本次生成的子体，同号余料可能早已分属其他刚体。
    const child=owner!=='fixed' && previous && !previous.has(owner);
    const included=owner===source || child;
    const components=connected(boxes).length;
    let total=0;
    for (const box of boxes) {
      const cells=occupancy(box).count;
      if (included) parts.set(box.id,(parts.get(box.id)??0)+cells);
      total+=cells;
    }
    for (const target of included?[counts,shape]:[counts]) {
      target.voxels+=total;
      target.components+=components;
      target.bodies++;
      if (owner==='fixed') target.fixed=total;
    }
    if (owner!=='fixed') {
      loose.add(owner);
      if (source==='fixed' && child) detached.push({serial:owner,voxels:total});
    }
  }
  body('fixed',world.blueprint.parts.flatMap(p=>world.missing.has(p.id)?[]:world.remnants.get(p.id)??[p]));
  for (const d of world.debris) body(d.serial,d.boxes);
  return {counts,parts,loose,shape,detached};
}

// 一次范围切削先改完命中的全部材料，再统一脱离。按原编号合计所有权转移前后的实际余量。
export function beginCut(world:WorldState,source:Source) {
  const rule=world.blueprint.experiment, log=world.cutLog;
  if (!rule || !log) return;
  const before=measure(world,source);
  return () => {
    const after=measure(world,source,before.loose);
    const edits:CutRecord['edits']=[];
    for (const [id,n] of before.parts) {
      const remaining=after.parts.get(id)??0;
      if (remaining!==n) edits.push({id,before:n,after:remaining});
    }
    log.push({rule,tick:world.tick,source,before:before.counts,after:after.counts,
      shape:{before:before.shape,after:after.shape},removed:before.shape.voxels-after.shape.voxels,
      edits,detached:after.detached});
  };
}
