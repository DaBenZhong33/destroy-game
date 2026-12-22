import * as T from 'three/webgpu';
import type { Obstacle } from '../city/types';
import type { ApartmentPart } from '../world/apartment.ts';
import { propBoxes } from '../world/props.ts';
import { roads } from '../city/road.ts';

// 位置由路缘横断面选取，树池避开路口、灯杆和 120 号门前。
const sites = [
  [-14.8, -3.97, 1.04], [-26.6, 5.37, 1.15], [15.1, 5.43, 1.04],
  [25.2, -3.92, 0.94], [40.9, 5.51, 1.09], [-4.54, -14.1, 0.93],
  [4.97, -25.2, 1.08], [-4.66, -40.4, 1.1], [5.41, 14.7, 1.02],
  [-4.17, 24.8, 1.12], [5.59, 41, 1.05],
];

function foliage(rand: () => number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.lineCap = 'round';
  for (let i = 0; i < 23; i++) {
    const angle = (rand() - 0.5) * 2.51;
    const radius = 105 + rand() * 89;
    const x = 128 + Math.sin(angle) * radius * 0.58, y = 223 - Math.cos(angle) * radius;
    ctx.lineWidth = 2.7;
    ctx.strokeStyle = '#614e2f';
    ctx.beginPath();
    ctx.moveTo(128, 250);
    ctx.quadraticCurveTo(128, 208, x, y);
    ctx.stroke();
    for (let j = 0; j < 26; j++) {
      const f = 0.46 + rand() * 0.57;
      const u = 128 + (x - 128) * f + (rand() - 0.5) * 43;
      const v = 220 + (y - 220) * f + (rand() - 0.5) * 47;
      ctx.fillStyle = `hsl(${65 + rand() * 25}, ${40 + rand() * 23}%, ${22 + 24 * rand() + f * 12}%)`;
      ctx.beginPath();
      ctx.ellipse(u, v, 4.1 + 4 * rand(), 3.7, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

export function buildTrees(scene: T.Scene, props?: ApartmentPart[]): Obstacle[] {
  let seed = 781;
  const rand = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  const obstacles: Obstacle[] = [];
  const branches = new T.InstancedMesh(new T.CylinderGeometry(0.63, 1, 1, 9),
    new T.MeshLambertMaterial({ color: 0x665444 }), sites.length * 19);
  const road = roads.get(scene);
  const grates = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), sites.length * 15);
  const leaves = new T.PlaneGeometry(1, 1, 2, 2).translate(0, 0.5, 0);
  const vertices = leaves.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    vertices.setZ(i, 0.24 * Math.abs(vertices.getX(i)) + 0.32 * vertices.getY(i) ** 2);
  }
  leaves.computeVertexNormals();
  const crowns = new T.InstancedMesh(leaves,
    new T.MeshLambertMaterial({ map: foliage(rand), side: T.DoubleSide, alphaTest: 0.39 }), sites.length * 90);
  branches.name = '行道树枝干';
  grates.name = '树池与铸铁格栅';
  crowns.name = '行道树冠';
  const part = new T.Object3D();
  const up = new T.Vector3(0, 1, 0);
  let branch = 0, cluster = 0, grate = 0;
  const branchIds: string[] = branches.userData.propIds = [];
  const crownIds: string[] = crowns.userData.propIds = [];

  function limb(tree: ReturnType<typeof propBoxes>, start: T.Vector3, end: T.Vector3, radius: number) {
    const axis = end.clone().sub(start);
    part.position.lerpVectors(start, end, 0.5);
    part.scale.set(radius, axis.length(), radius);
    part.quaternion.setFromUnitVectors(up, axis.clone().normalize());
    part.updateMatrix();
    branchIds[branch] = tree.id;
    branches.setMatrixAt(branch++, part.matrix);
    // 同一枝条的上下两段在交界处共享水平面，不用实心大盒填死树杈。
    const count = Math.ceil(axis.length() / .55);
    axis.divideScalar(count);
    for (let i = 0; i < count; i++) {
      const span = radius * (2 - .74 * (i + .5) / count);
      tree.box(start.x + axis.x*(i+.5), start.y + axis.y*(i+.5), start.z + axis.z*(i+.5),
        span + Math.abs(axis.x), axis.y, span + Math.abs(axis.z), 0x665444, 'wood');
    }
  }

  for (const [x, z, scale] of sites) {
    const radius = 0.148 * scale;
    const tree = propBoxes(props, `tree:${x}:${z}`);
    obstacles.push({ id: tree.id, x, z, halfX: radius, halfZ: radius });
    for (let k = -1; k < 14; k++) {
      const base = k < 0;
      part.position.set(base ? x : x + (k - 6.5) * 0.09, base ? 0.157 : 0.17, z);
      part.rotation.set(0, 0, 0);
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
    const hue = new T.Color().setHSL(0.13 + 0.13 * rand(), 0.54, 0.69, T.SRGBColorSpace);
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
      for (let k = 0; k < 10; k++) {
        part.position.lerpVectors(joint, tip, 0.47 + rand() * 0.56);
        const size = (1.19 + 0.77 * rand()) * scale;
        part.scale.set(size, size, size);
        part.rotation.set(rand() * 0.98, a + k * 2.4, (rand() - 0.5) * 1.46, 'YXZ');
        part.updateMatrix();
        crownIds[cluster] = tree.id;
        crowns.setMatrixAt(cluster, part.matrix);
        crowns.setColorAt(cluster++, hue.clone().multiplyScalar(0.77 + j * 0.08 + rand() * 0.52));
      }
    }
  }
  for (const mesh of road ? [branches, crowns] : [branches, grates, crowns]) {
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
  return obstacles;
}
