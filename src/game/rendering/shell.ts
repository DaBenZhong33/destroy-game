import * as T from 'three/webgpu';
import type { ApartmentPart } from '../world/apartment';
import { structural } from '../destruction/structure';

export function buildEnvelope(scene: T.Scene, parts: readonly ApartmentPart[]) {
  const geometry = new T.BoxGeometry();
  const helper = new T.Object3D();
  for (const glass of [false,true]) {
    const group = parts.filter(p=>!structural(p) && (p.material==='glass')===glass);
    if (!group.length) continue;
    const material = glass ? new T.MeshPhongMaterial({specular:0xffffff,shininess:72,
      transparent:true,opacity:.36,depthWrite:false}) : new T.MeshLambertMaterial();
    const mesh = new T.InstancedMesh(geometry,material,group.length);
    mesh.userData.partIds = group.map(p=>p.id);
    mesh.name = glass ? '120 玻璃窗格' : '120 金属框与窗台';
    mesh.castShadow = mesh.receiveShadow = !glass;
    group.forEach((p,i)=>{
      helper.position.set(p.x,p.y,p.z);
      helper.scale.set(p.width,p.height,p.depth);
      helper.updateMatrix();
      mesh.setMatrixAt(i,helper.matrix);
      mesh.setColorAt(i,new T.Color(glass ? 0x86c8df : p.color));
    });
    scene.add(mesh);
  }
}
