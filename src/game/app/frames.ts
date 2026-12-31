import { Matrix4, Vector3 } from 'three/webgpu';
import type { WorldState, VisibleWorld } from '../world/state.ts';
import type { VisibleDebris } from '../physics/rubble.ts';
import type { Part } from '../engine/types.ts';
import type { Cut } from '../destruction/fracture.ts';
import type { MaterialState } from '../destruction/materialRules.ts';
import type { CutRecord } from '../destruction/cutRecord.ts';

type Fixed = {id:string;missing:boolean;boxes?:Part[];cuts?:Cut[];retained:boolean;material?:MaterialState};
type Shape = Pick<VisibleDebris,'serial'|'boxes'|'radiusSq'|'level'|'span'|'material'> & {center:number[]};
type Geometry = {fixed:Fixed[];added:Shape[];removed:number[];poses:Float64Array;records?:CutRecord[]};
const stride=20; // 编号、质心和原始矩阵。保留双精度，避免远端小盒的射线偏差。

// 每次发包都以最后发出的集合为基准。跳过中间显示帧时仍可完整恢复最终的盒归属。
export function encodeGeometry(world:WorldState) {
  const seen = new Map<number,number>();
  let reported=0;
  const changed = new Set([...world.remnants.keys(),...world.missing,...world.cuts.keys(),
    ...world.materialStates.keys(),...world.supports.retained.keys()]);
  world.fixedChanges=changed;
  return () => {
    const packet:Geometry={fixed:[],added:[],removed:[],poses:new Float64Array(world.debris.size*stride)};
    // 合帧保留每次切削，暂停恢复或重建换用新编码器时补全本轮记录。
    if (world.cutLog && world.cutLog.length>reported) {
      packet.records=world.cutLog.slice(reported);
      reported=world.cutLog.length;
    }
    for (const id of changed) {
      packet.fixed.push({id,boxes:world.remnants.get(id),missing:world.missing.has(id),cuts:world.cuts.get(id),
        retained:world.supports.retained.has(id),material:world.materialStates.get(id)});
    }
    changed.clear();
    const alive = new Set<number>();
    let index=0;
    for (const d of world.debris) {
      const {serial,boxes,center,material,span,radiusSq,level,materialRevision}=d;
      alive.add(serial);
      if (seen.get(serial)!==materialRevision) {
        packet.added.push({serial,boxes,center:center.toArray(),material,span,radiusSq,level});
        seen.set(serial,materialRevision);
      }
      packet.poses[index]=serial;
      d.worldCenter.toArray(packet.poses,index+1);
      d.matrix.toArray(packet.poses,index+4);
      index+=stride;
    }
    for (const serial of seen.keys()) if (!alive.has(serial)) {
      packet.removed.push(serial);
      seen.delete(serial);
    }
    return packet;
  };
}

export function decodeGeometry(world:VisibleWorld,parts:ReadonlyMap<string,Part>) {
  const pieces = new Map<number,VisibleDebris>();
  function clear() {
    pieces.clear();
    world.debris.clear();
  }
  function apply({fixed,added,removed,poses,records}:Geometry,full:boolean) {
    if (full) clear();
    if (world.cutLog) {
      if (full) world.cutLog.length=0;
      if (records) world.cutLog.push(...records);
    }
    for (const {id,missing,boxes,cuts,retained,material} of fixed) {
      if (missing) world.missing.add(id);
      if (boxes) {
        // 初始轮廓在显示层按引用区分，跨线程复制后要重新指回本地蓝图。
        const profile=parts.get(id)?.profile;
        world.remnants.set(id,(!cuts && !retained && profile) || boxes);
      }
      if (retained) world.supports.retained.set(id,boxes??[]);
      if (cuts) world.cuts.set(id,cuts);
      if (material) world.materialStates.set(id,material);
    }
    if (fixed.length) world.refreshSurfaces(fixed.map(f=>f.id));
    for (const serial of removed) {
      world.debris.delete(pieces.get(serial)!);
      pieces.delete(serial);
    }
    for (const shape of added) {
      const prior = pieces.get(shape.serial);
      if (prior) {
        prior.material=shape.material;
        prior.boxes=shape.boxes;
        continue;
      }
      const d={...shape,center:new Vector3().fromArray(shape.center),worldCenter:new Vector3(),
        matrix:new Matrix4(),inverse:new Matrix4()};
      pieces.set(d.serial,d);
      world.debris.add(d);
    }
    for (let i=0;i<poses.length;i+=stride) {
      const d=pieces.get(poses[i])!;
      d.worldCenter.fromArray(poses,i+1);
      d.matrix.fromArray(poses,i+4);
      d.inverse.copy(d.matrix).invert();
    }
  }
  return {apply,clear};
}

export type {Geometry};
