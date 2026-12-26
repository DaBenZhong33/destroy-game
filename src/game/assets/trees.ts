import * as T from 'three/webgpu';
import type { Obstacle } from '../city/types';
import type { ApartmentPart } from '../world/apartment.ts';
import { propBoxes } from '../world/props.ts';
import { roads } from '../city/road.ts';
import type { Placement } from '../city/streetLayout.ts';

// 位置由路缘横断面选取，树池避开路口、灯杆和 120 号门前。
const sites = [
  [-14.8, -3.97, 1.04], [-26.6, 5.37, 1.15], [15.1, 5.43, 1.04],
  [25.2, -3.92, 0.94], [40.9, 5.51, 1.09], [-4.54, -14.1, 0.93],
  [4.97, -25.2, 1.08], [-4.66, -40.4, 1.1], [5.41, 14.7, 1.02],
  [-4.17, 24.8, 1.12], [5.59, 41, 1.05],
];

export function buildTrees(scene: T.Scene, props?: ApartmentPart[], layout?:Placement[]): Obstacle[] {
  const trees=layout?.filter(p=>p.kind==='tree') ?? sites.map(([x,z,scale])=>({x,z,scale,id:`tree:${x}:${z}`,seed:undefined}));
  // 旧档按分枝顺序编号。781 经过旧叶片纹理的 23 * (2 + 26 * 8) 次取样后即为此状态。
  let seed = 3748310467;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  const obstacles: Obstacle[] = [];
  const road = roads.get(scene);
  const grates = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), trees.length * 15);
  grates.name = '树池与铸铁格栅';
  const part = new T.Object3D();
  let grate = 0;

  function limb(tree: ReturnType<typeof propBoxes>, start: T.Vector3, end: T.Vector3, radius: number) {
    const axis = end.clone().sub(start);
    // 同一枝条的上下两段在交界处共享水平面，不用实心大盒填死树杈。
    const count = Math.ceil(axis.length() / .55);
    axis.divideScalar(count);
    for (let i = 0; i < count; i++) {
      const span = radius * (2 - .74 * (i + .5) / count);
      tree.box(start.x + axis.x*(i+.5), start.y + axis.y*(i+.5), start.z + axis.z*(i+.5),
        span + Math.abs(axis.x), axis.y, span + Math.abs(axis.z), 0x665444, 'wood');
    }
  }

  for (const {x,z,scale,id,seed:slot} of trees) {
    if (slot!==undefined) seed=slot;
    const radius = 0.148 * scale;
    const tree = propBoxes(props, id);
    obstacles.push({ id: tree.id, x, z, halfX: radius, halfZ: radius });
    for (let k = -1; k < 14; k++) {
      const base = k < 0;
      part.position.set(base ? x : x + (k - 6.5) * 0.09, base ? 0.157 : 0.17, z);
      part.scale.set(base ? 1.29 : 0.051, 0.014, 1.29);
      if (road) {
        road.stamps.push({x:part.position.x,z,width:part.scale.x,depth:1.29,turn:false,cover:false,grate:!base});
        continue;
      }
      part.updateMatrix();
      grates.setMatrixAt(grate, part.matrix);
      grates.setColorAt(grate++, new T.Color(base ? 0x554438 : 0x333736));
    }
    const root = new T.Vector3(x, 0.15, z);
    const fork = new T.Vector3(x + 0.11, 2.5 * scale, z - 0.06);
    limb(tree, root, fork, radius);
    rand(); // 旧版每棵树的贴片色调。
    for (let j = 0; j < 9; j++) {
      const a = j * 2.4 + rand() * 0.4;
      const r = (1.65 - j * 0.15) * scale;
      const tip = fork.clone().add(new T.Vector3(Math.sin(a) * r, (1.2 + 0.27 * j + rand() * 0.43) * scale, Math.cos(a) * r));
      const joint = fork.clone().lerp(tip, 0.48);
      joint.y -= 0.21;
      limb(tree, fork, joint, 0.078 * scale);
      limb(tree, joint, tip, 0.05 * scale);
      const leaf = new T.Color().setHSL(.21 + j * .005, .46, .27 + j * .019, T.SRGBColorSpace);
      for (let layer = 0; layer < 3; layer++) {
        const p = joint.clone().lerp(tip, .61 + layer * .21);
        const span = (layer === 1 ? 1.28 : .94) * scale;
        tree.box(p.x, p.y + (.13 + layer * .37) * scale, p.z, span, .78 * scale, span * .95,
          leaf.clone().multiplyScalar(.8 + layer * .24).getHex(), 'fabric');
      }
      // 每根枝条原有十张叶片贴图，每张取五个随机数，跳过后下一枝的位置保持不变。
      for (let k = 0; k < 10 * 5; k++) rand();
    }
  }
  if (!road) {
    grates.castShadow = grates.receiveShadow = true;
    scene.add(grates);
  }
  return obstacles;
}
