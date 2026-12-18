import * as T from 'three/webgpu';
import type { Point } from '../destruction/damage';
import {baseId, structural} from '../destruction/structure';
import type { WorldState } from '../world/state';
import type { ApartmentPart as Part } from '../world/apartment';
import { createImpacts } from '../effects/impacts';
import { masonry } from './masonry';
import { fragments } from './fragments';
import { glassDamage } from './cracks';
import type {buildFacades} from '../city/facades';

function distance(point: Point, p: Part) {
  return Math.max(0, Math.abs(point.x-p.x)-p.width/2)**2 +
    Math.max(0, Math.abs(point.y-p.y)-p.height/2)**2 + Math.max(0, Math.abs(point.z-p.z)-p.depth/2)**2;
}

export function projection(scene: T.Scene, world: WorldState, facade: ReturnType<typeof buildFacades>) {
  const parts = new Map(world.blueprint.parts.map(p => [p.id, p]));
  const walls = masonry(scene, world.blueprint.parts);
  const pieces = fragments(scene,parts);
  const replaced = new Set<string>();
  const syncGlass = glassDamage(scene,world.blueprint.parts);
  const hidden = new T.Matrix4().makeScale(0, 0, 0);
  const temp = new T.Matrix4();
  const attachments: (()=>void)[] = [];
  const exterior = world.blueprint.parts.filter(p => p.id.startsWith('shell/') && !p.id.includes('threshold'));
  const fixed = new Map<string, Part[]>();
  const moving = new Map<string, {box: Part; matrix: T.Matrix4}[]>();
  const owners = new WeakMap<Point, Part>();
  function find(point: Point, candidates: readonly Part[]) {
    let best = Infinity, result: Part | undefined;
    for (const p of candidates) {
      const d = distance(point,p);
      if (d < best) { best = d; result = p; }
    }
    return result!;
  }
  function pose(point: Point, part: Part) {
    // 破碎附件的每块已有独立实例，原网格及同挂点的文字不能再跟随其中一块。
    if (!structural(part)) return replaced.has(part.id) ? null : undefined;
    const list = moving.get(part.id);
    const boxes = fixed.get(part.id);
    if (list) {
      let best = Infinity, matrix: T.Matrix4 | undefined;
      for (const {box,matrix:m} of list) {
        const d = distance(point,box);
        if (d < best) { best = d; matrix = m; }
      }
      // 同一面墙可同时有固定部分与被切下的动态部分，附属物跟随原落点。
      if (world.missing.has(part.id) || !boxes || best < distance(point,find(point,boxes))) {
        return best > distance(point,part)+.025 ? null : matrix;
      }
    }
    if (world.missing.has(part.id)) return null;
    if (boxes && distance(point,find(point,boxes)) > distance(point,part) + .025) return null;
    return undefined;
  }
  function owner(point: Point & {fixture?:string}) {
    if (point.fixture) return pose(point,parts.get(point.fixture)!);
    let p = owners.get(point);
    if (!p) {
      p = point.y >= 7.7 && point.z > 10 && point.x < -10 && point.x > -12
        ? parts.get('120/tower')! : find(point,exterior);
      owners.set(point,p);
    }
    return pose(point,p);
  }
  scene.traverse(mesh => {
    if (mesh instanceof T.InstancedMesh && mesh.userData.partIds) {
      mesh.frustumCulled = false;
      mesh.userData.partIds.forEach((id: string, index: number) => {
        const matrix = new T.Matrix4();
        mesh.getMatrixAt(index, matrix);
        const point = new T.Vector3().setFromMatrixPosition(matrix);
        const p = parts.get(id) ?? find(point,world.blueprint.parts.filter(b => baseId(b.id) === id));
        const previous = matrix.clone();
        attachments.push(() => {
          const m = pose(point,p);
          const next = m === null ? hidden : m ? temp.multiplyMatrices(m,matrix) : matrix;
          if (previous.equals(next)) return;
          previous.copy(next);
          mesh.setMatrixAt(index,next);
          mesh.instanceMatrix.needsUpdate = true;
        });
      });
    } else if (mesh.userData.partId) {
      const part = parts.get(mesh.userData.partId)!;
      attachments.push(() => { mesh.visible = !replaced.has(part.id); });
    }
  });
  const effects = createImpacts(scene);
  function sync() {
    const start = performance.now();
    replaced.clear();
    for (const id of world.missing) replaced.add(id);
    fixed.clear();
    for (const [id,boxes] of world.remnants) {
      if (world.missing.has(id)) continue;
      if (structural(parts.get(id)!)) {
        if (boxes.length) fixed.set(id,boxes);
      } else {
        replaced.add(id);
        for (const box of boxes) pieces.add(box);
      }
    }
    moving.clear();
    for (const d of world.debris) for (const box of d.boxes) {
      if (!structural(box)) {
        replaced.add(box.id);
        pieces.add(box,d.matrix);
        continue;
      }
      if (d.level === 4) continue;
      if (!moving.has(box.id)) moving.set(box.id,[]);
      moving.get(box.id)!.push({box,matrix:d.matrix});
    }
    walls.sync(world.surfaces, world.debris);
    pieces.flush();
    syncGlass(world.marks,replaced);
    for (const update of attachments) update();
    facade.sync(owner);
    world.meshMs = performance.now() - start;
  }
  return {sync, effects, parts};
}
