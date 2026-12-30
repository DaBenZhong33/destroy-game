import {assertPitch} from './pitch.ts';
import type {Part,VoxelAsset} from './types.ts';
import {connected} from '../destruction/connectivity.ts';

export interface Placement {
  id: string;
  x: number;
  y: number;
  z: number;
}

// 原点取模型底面中心。同一资源可多次放置，实例之间不共享地基和破坏状态。
export function instantiate(asset:VoxelAsset, origin:Placement):Part[] {
  const {pitch,size,boxes} = asset;
  assertPitch(pitch);
  const grid = {group:origin.id,pitch};
  const parts:Part[] = [];
  for (const [i,b] of boxes.entries()) {
    // 切削器的厚度掩码最多 30 层，沿 z 分页不会引入新的外表面。
    for (let start=0; start<b.d; start+=30) {
      const depth = Math.min(b.d-start,30);
      parts.push({
        id:`${origin.id}/${i}:${start}`, grid, kind:'voxel', material:b.material, materialSource:b.materialSource, color:b.color,
        anchor:!!b.anchor, protected:!!b.protected,
        x:origin.x+(b.x+(b.w-size[0])/2)*pitch, y:origin.y+(b.y+b.h/2)*pitch,
        z:origin.z+(b.z+start+(depth-size[2])/2)*pitch,
        width:b.w*pitch, height:b.h*pitch, depth:depth*pitch,
      });
    }
  }
  return parts;
}

export function instances(parts:readonly Part[]) {
  const groups = new Map<string,Part[]>();
  for (const part of parts) if (part.grid) {
    const id = part.grid.group;
    if (!groups.has(id)) groups.set(id,[]);
    groups.get(id)!.push(part);
  }
  return groups;
}

export function unsupportedComponents(boxes:Part[]) {
  return connected(boxes).filter(group=>!group.some(box=>box.anchor));
}
