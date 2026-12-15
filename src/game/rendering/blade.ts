import * as T from 'three/webgpu';
import { frontageTexture, tileBounds } from '../assets/facadeTextures';
import type { SignPose } from '../physics/sign';

export function createBlade(scene: T.Scene) {
  const map = frontageTexture();
  const [x, y, w, h] = tileBounds(13);
  map.repeat.set((w - 6) / 2048, (h - 6) / 2048);
  map.offset.set((x + 3) / 2048, 1 - (y + h - 3) / 2048);
  const face = new T.MeshLambertMaterial({map});
  const frame = new T.MeshLambertMaterial({color: 0xad261e});
  const blade = new T.Mesh(new T.BoxGeometry(.23, 1.96, 1.12), [face, face, frame, frame, frame, frame]);
  blade.name = '120/DELI';
  blade.castShadow = blade.receiveShadow = true;
  scene.add(blade);
  const ray = new T.Raycaster();
  return {
    sync(p: SignPose) {
      blade.position.set(p.x, p.y, p.z);
      blade.quaternion.set(p.qx, p.qy, p.qz, p.qw);
      blade.updateMatrixWorld();
    },
    distance(origin: T.Vector3, direction: T.Vector3) {
      ray.set(origin, direction);
      return ray.intersectObject(blade, false)[0]?.distance ?? Infinity;
    },
  };
}
