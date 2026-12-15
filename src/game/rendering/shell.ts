import * as T from 'three/webgpu';
import type { ApartmentPart } from '../world/apartment';
import { brickTexture } from '../assets/facadeTextures';

export function buildEnvelope(scene: T.Scene, parts: readonly ApartmentPart[]) {
  const bricks = new T.MeshLambertMaterial({color: 0xd07854, map: brickTexture()});
  const glass = new T.MeshPhongMaterial({color: 0x8bc4dc, specular: 0xffffff, transparent: true,
    opacity: .29, depthWrite: false});
  const stone = new T.MeshLambertMaterial({color: 0xb6afa4});
  for (const p of parts) {
    const geometry = new T.BoxGeometry(p.width, p.height, p.depth);
    const {uv, position, normal} = geometry.attributes;
    for (let i = 0; i < uv.count; i++) {
      const along = Math.abs(normal.getX(i)) > .5 ? position.getZ(i) + p.z : position.getX(i) + p.x;
      uv.setXY(i, along / 3.52, (position.getY(i) + p.y) / 3.6);
    }
    const mesh = new T.Mesh(geometry, p.material === 'glass' ? glass : p.material === 'brick' ? bricks : stone);
    mesh.position.set(p.x, p.y, p.z);
    mesh.name = p.id;
    mesh.userData.partId = p.id;
    mesh.castShadow = mesh.receiveShadow = p.material !== 'glass';
    scene.add(mesh);
  }
}
