import type {Part} from '../engine/types.ts';
import {pitch} from '../engine/pitch.ts';
import {connected,cutGroups} from './connectivity.ts';

export type MaterialResponse = 'glass' | 'wood' | 'brick' | 'concrete' | 'rebar' | 'metal-beam' | 'generic';
export type MaterialRule = {
  material: Part['material'];
  response: MaterialResponse;
  threshold: number;
  grain?: 'x'|'y'|'z';
  pure: boolean;
  reinforced: boolean;
};
export type RebarState = {id:string; axis:'x'|'y'|'z'; exposed:boolean; broken:boolean};
export type MaterialState = {
  response: MaterialResponse;
  grain?: 'x'|'y'|'z';
  brokenBonds: string[];
  rebar: RebarState[];
  bend?: {yielded:boolean; broken:boolean; angle:number; pivot:number; segments: number};
};

const thresholds: Record<Part['material'],number> = {
  glass: 2.4, wood: 5.5, brick: 6.5, concrete: 9, metal: 30, fabric: 3,
};
const structuralRoles = new Set(['wall','column','beam','slab','roof']);
const grainAxes = ['x','y','z'] as const;
const dimensions = {x:'width', y:'height', z:'depth'} as const;

function span(boxes: readonly Part[], axis: keyof typeof dimensions) {
  const size = dimensions[axis];
  return Math.max(...boxes.map(p => p[axis] + p[size] / 2)) -
    Math.min(...boxes.map(p => p[axis] - p[size] / 2));
}

function grain(boxes: readonly Part[]): 'x'|'y'|'z' {
  return grainAxes.reduce((best, axis) => span(boxes, axis) > span(boxes, best) ? axis : best, 'x');
}

export function materialRule(boxes: readonly Part[], thresholdScale = 1): MaterialRule {
  if (!boxes.length) throw new Error('材质规则不能接收空部件');
  const material = boxes[0].material;
  const pure = boxes.every(p => p.material === material);
  const reinforced = pure && material === 'concrete' && boxes.some(p => structuralRoles.has(p.role ?? ''));
  let response: MaterialResponse = 'generic';
  if (pure && material === 'glass') response = 'glass';
  else if (pure && material === 'wood') response = 'wood';
  else if (pure && material === 'brick') response = 'brick';
  else if (reinforced) response = 'rebar';
  else if (pure && material === 'concrete') response = 'concrete';
  else if (pure && material === 'metal' && boxes.some(p => p.role === 'beam')) response = 'metal-beam';
  return {material, response, threshold: thresholds[material] * thresholdScale, pure, reinforced,
    ...(response === 'wood' ? {grain: grain(boxes)} : {})};
}

function barAxis(box: Part): 'x'|'y'|'z' {
  return span([box],'x') >= span([box],'z') ? 'x' : 'z';
}

export function createMaterialState(boxes: readonly Part[]): MaterialState {
  const rule = materialRule(boxes);
  const rebar: RebarState[] = [];
  if (rule.response === 'rebar') {
    for (const box of boxes) {
      const axis = barAxis(box);
      const count = Math.max(1, Math.floor(span([box],axis) / pitch / 10));
      for (let i=0; i<count; i++) rebar.push({id:`${box.id}/rebar/${i}`,axis,exposed:false,broken:false});
    }
  }
  return {response:rule.response, grain:rule.grain, brokenBonds:[], rebar};
}

export function childMaterialState(parent: MaterialState, boxes: readonly Part[]): MaterialState {
  const state = createMaterialState(boxes);
  state.brokenBonds = parent.brokenBonds.filter(bond => boxes.some(box => bond.startsWith(box.id+'/')));
  state.rebar = state.rebar.map(bar => {
    const previous = parent.rebar.find(item => item.id === bar.id);
    return previous ? {...bar, exposed:previous.exposed, broken:previous.broken} : bar;
  });
  if (parent.bend && state.response === 'metal-beam') state.bend = {...parent.bend};
  return state;
}

export function materialImpact(state: MaterialState, speed: number, point: {x:number;y:number;z:number}, boxes: readonly Part[]) {
  if (state.response === 'brick' && speed > 6.5) {
    for (const box of boxes) state.brokenBonds.push(`${box.id}/mortar/${Math.round(point.y/pitch)}`);
  }
  if (state.response === 'rebar' && speed > 9) {
    for (const bar of state.rebar) {
      bar.exposed = true;
      if (speed >= 24 && Math.abs(point[bar.axis] - boxes[0][bar.axis]) < 1.5) bar.broken = true;
    }
  }
  if (state.response === 'metal-beam') {
    state.bend ??= {yielded:false,broken:false,angle:0,pivot:point.x,segments:1};
    if (speed > 9) {
      state.bend.yielded = true;
      state.bend.angle = Math.min(Math.PI/3, (speed-9)/(24-9)*Math.PI/3);
      state.bend.pivot = point.x;
    }
    if (speed >= 24) { state.bend.broken = true; state.bend.segments = 2; }
  }
}

function cutAt(boxes: Part[], axis: 'x'|'y'|'z', plane: number): Part[][] {
  const pieces = cutGroups(boxes, axis, plane).filter(group => group.length);
  return pieces.length > 1 ? pieces : [boxes];
}

function splitAxis(boxes: readonly Part[], axis: 'x'|'y'|'z', point: number) {
  const size = dimensions[axis];
  const low = Math.min(...boxes.map(p => p[axis] - p[size] / 2));
  const high = Math.max(...boxes.map(p => p[axis] + p[size] / 2));
  const cells = Math.max(2, Math.floor((high - low) / pitch));
  if (cells < 2) return [boxes.slice() as Part[]];
  const hit = Math.max(low + pitch, Math.min(high - pitch, point));
  const snapped = low + Math.round((hit - low) / pitch) * pitch;
  const plane = Math.max(low + pitch, Math.min(high - pitch, snapped));
  return cutAt([...boxes], axis, plane);
}

/**
 * 碰撞后的材质分派。函数只重分组现有盒，不删除材料，便于残骸继续受击和读档。
 */
export function fractureByMaterial(boxes: readonly Part[], speed: number,
                                   point: {x:number;y:number;z:number} = {x:0,y:0,z:0}): Part[][] {
  if (!boxes.length) return [];
  const rule = materialRule(boxes);
  if (!rule.pure || speed <= rule.threshold) return [boxes.slice() as Part[]];
  if (rule.response === 'glass') {
    const area = Math.max(...boxes.map(b=>{
      const axes = [b.width,b.height,b.depth].sort((a,c)=>c-a);
      return axes[0]*axes[1] / .02;
    }));
    const target = Math.min(64, Math.max(2, Math.ceil(area)));
    const pieces: Part[][] = [[...boxes]];
    while (pieces.length < target) {
      const index = pieces.reduce((best, group, i) => span(group, grain(group)) > span(pieces[best], grain(pieces[best])) ? i : best, 0);
      const group = pieces.splice(index,1)[0];
      const axis = grain(group);
      const split = splitAxis(group, axis, point[axis]);
      if (split.length < 2) { pieces.push(group); break; }
      pieces.push(...split);
    }
    return pieces;
  }
  if (rule.response === 'wood') {
    const axis = grainAxes.filter(axis => axis !== rule.grain)
      .sort((a,b) => span(boxes,b) - span(boxes,a))[0];
    return splitAxis(boxes, axis, point[axis]);
  }
  if (rule.response === 'brick') {
    // 砖墙先沿灰缝方向断开。强度更高的砖体由后续普通碰撞切削处理。
    return splitAxis(boxes, 'y', point.y);
  }
  if (rule.response === 'rebar' || rule.response === 'concrete') {
    const axis = grain(boxes);
    return splitAxis(boxes, axis, point[axis]);
  }
  if (rule.response === 'metal-beam' && speed >= 24) {
    return splitAxis(boxes, 'x', point.x);
  }
  return [boxes.slice() as Part[]];
}

export function materialAudit(parts: readonly Part[]) {
  return parts.map(part => {
    const rule = materialRule([part]);
    return {id:part.id, role:part.role ?? part.kind, material:part.material,
      source:part.materialSource ?? 'scene-default', response:rule.response,
      threshold:rule.threshold, pure:rule.pure, reinforced:rule.reinforced,
      width:part.width, height:part.height, depth:part.depth};
  });
}

export function materialGroups(parts: readonly Part[]) {
  return connected([...parts]).map(group => ({ids:group.map(p=>p.id), rule:materialRule(group)}));
}
