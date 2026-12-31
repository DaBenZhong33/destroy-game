import type { Matrix4 } from 'three/webgpu';
import type { VisibleWorld } from '../world/state.ts';

export type Track = (pose: Matrix4, update: () => void) => void;

// 切削和恢复会换掉刚体及其局部盒；普通物理步只原位改写刚体矩阵。
export function motionBindings() {
  const poses = new Map<Matrix4,{last:Matrix4; boxes:object; writes:(()=>void)[]}>();
  let revision = -1, generation = -1;
  const track: Track = (pose,update) => poses.get(pose)!.writes.push(update);
  function move(world: Pick<VisibleWorld,'surfaceRevision'|'generation'|'debris'>) {
    let same = world.surfaceRevision === revision && world.generation === generation &&
      poses.size === world.debris.size;
    if (same) for (const d of world.debris) {
      if (poses.get(d.matrix)?.boxes !== d.boxes) {
        same = false;
        break;
      }
    }
    if (!same) {
      revision = world.surfaceRevision;
      generation = world.generation;
      poses.clear();
      for (const d of world.debris) poses.set(d.matrix,{last:d.matrix.clone(),boxes:d.boxes,writes:[]});
      return false;
    }
    for (const [pose,{last,writes}] of poses) {
      if (last.equals(pose)) continue;
      last.copy(pose);
      for (const write of writes) write();
    }
    return true;
  }
  return {move,track};
}
