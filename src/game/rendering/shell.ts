import * as T from 'three/webgpu';
import type { ApartmentPart } from '../world/apartment';
import { structural } from '../destruction/structure';

export function buildEnvelope(scene: T.Scene, parts: readonly ApartmentPart[]) {
  const glass = new T.MeshPhongMaterial({color: 0x8bc4dc, specular: 0xffffff, transparent: true,
    opacity: .29, depthWrite: false});
  for (const p of parts) {
    if (structural(p)) continue;
    const geometry = new T.BoxGeometry(p.width, p.height, p.depth);
    const mesh = new T.Mesh(geometry, glass);
    mesh.position.set(p.x, p.y, p.z);
    mesh.name = p.id;
    mesh.userData.partId = p.id;
    scene.add(mesh);
  }
}
