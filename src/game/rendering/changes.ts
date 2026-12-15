import * as T from 'three/webgpu';
import { hardness } from '../destruction/damage';
import type { WorldState } from '../world/state';
import { createImpacts } from '../effects/impacts';

export function projection(scene: T.Scene, world: WorldState) {
  const parts = new Map(world.blueprint.parts.map(p => [p.id, p]));
  const visibility = new Map<string, ((visible: boolean) => void)[]>();
  const hidden = new T.Matrix4().makeScale(0, 0, 0);
  scene.traverse(mesh => {
    if (mesh instanceof T.InstancedMesh && mesh.userData.partIds) {
      mesh.userData.partIds.forEach((id: string, index: number) => {
        const matrix = new T.Matrix4();
        mesh.getMatrixAt(index, matrix);
        if (!visibility.has(id)) visibility.set(id, []);
        visibility.get(id)!.push(visible => {
          mesh.setMatrixAt(index, visible ? matrix : hidden);
          mesh.instanceMatrix.needsUpdate = true;
        });
      });
    } else if (mesh.userData.partId) {
      visibility.set(mesh.userData.partId, [visible => { mesh.visible = visible; }]);
    }
  });
  const effects = createImpacts(scene);
  function sync(ids: Iterable<string>, live = true) {
    const start = performance.now();
    for (const id of ids) {
      const part = parts.get(id)!, mark = world.marks.get(id);
      const removed = world.missing.has(id);
      for (const show of visibility.get(id) ?? []) show(!removed);
      if (mark && !removed) effects.mark(part, mark.point, mark.amount / hardness[part.material]);
      else effects.clear(id);
      if (live && removed && mark) effects.burst(part, mark.point);
    }
    scene.traverse(object => { if (object instanceof T.DirectionalLight) object.shadow.needsUpdate = true; });
    world.meshMs = performance.now() - start;
  }
  return {sync, effects, parts};
}
