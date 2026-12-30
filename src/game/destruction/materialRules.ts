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
export function fractureByMaterial(boxes: readonly Part[], speed: number, point: Part['x'] = 0): Part[][] {
  if (!boxes.length) return [];
  const rule = materialRule(boxes);
  if (!rule.pure || speed <= rule.threshold) return [boxes.slice() as Part[]];
  if (rule.response === 'glass') {
    const axis = grain(boxes);
    return splitAxis(boxes, axis, point);
  }
  if (rule.response === 'wood') {
    const axis = grainAxes.filter(axis => axis !== rule.grain)
      .sort((a,b) => span(boxes,b) - span(boxes,a))[0];
    return splitAxis(boxes, axis, point);
  }
  if (rule.response === 'brick') {
    // 砖墙先沿灰缝方向断开。强度更高的砖体由后续普通碰撞切削处理。
    return splitAxis(boxes, 'y', point);
  }
  // 混凝土、配筋混凝土和金属梁保留各自的撞击切削/弯折入口。
  return [boxes.slice() as Part[]];
}

export function materialAudit(parts: readonly Part[]) {
  return parts.map(part => {
    const rule = materialRule([part]);
    return {id:part.id, role:part.role ?? part.kind, material:part.material,
      source:part.materialSource ?? 'scene-default', response:rule.response,
      threshold:rule.threshold, pure:rule.pure, reinforced:rule.reinforced};
  });
}

export function materialGroups(parts: readonly Part[]) {
  return connected([...parts]).map(group => ({ids:group.map(p=>p.id), rule:materialRule(group)}));
}
