import * as T from 'three/webgpu';
import type { Point } from '../destruction/damage';
import {baseId, structural} from '../destruction/structure';
import type { WorldState } from '../world/state';
import type { ApartmentPart as Part } from '../world/apartment';
import { createImpacts } from '../effects/impacts';
import { masonry } from './masonry';
import { fragments } from './fragments';
import type {buildFacades} from '../city/facades';
import {roadView} from '../city/streets';
import {assemblies, road, roadside} from '../destruction/assemblies';
import {modelView} from './models';
import {shopSigns} from './signs';
import {motionBindings} from './motion';

function distance(point: Point, p: Part) {
  return Math.max(0, Math.abs(point.x-p.x)-p.width/2)**2 +
    Math.max(0, Math.abs(point.y-p.y)-p.height/2)**2 + Math.max(0, Math.abs(point.z-p.z)-p.depth/2)**2;
}

export function projection(scene: T.Scene, world: WorldState, facade?: ReturnType<typeof buildFacades>) {
  const parts = new Map(world.blueprint.parts.map(p => [p.id, p]));
  const motion = motionBindings();
  const structure = world.blueprint.parts.filter(structural);
  const signs = facade && shopSigns(scene,world,parts,facade.signs,facade.frontSigns,facade.atlas);
  const walls = facade && masonry(scene, world.blueprint.parts);
  const models = world.blueprint.parts.some(p=>p.grid) ? modelView(scene,world) : undefined;
  const street = assemblies(world.blueprint.parts.filter(p=>p.id.startsWith('prop/')));
  const damaged = new Set<string>();
  const pavement = roadView(scene,world);
  const pieces = fragments(scene,motion.track);
  const replaced = new Set<string>();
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
    if (mesh.userData.propId) {
      attachments.push(()=>{ mesh.visible = !damaged.has(mesh.userData.propId); });
    } else if (mesh instanceof T.InstancedMesh && mesh.userData.propIds) {
      mesh.userData.propIds.forEach((id:string|undefined,index:number)=>{
        if (!id) return;
        const matrix = new T.Matrix4();
        mesh.getMatrixAt(index,matrix);
        let visible = true;
        attachments.push(()=>{
          const show = !damaged.has(id);
          if (visible === show) return;
          visible = show;
          mesh.setMatrixAt(index,show ? matrix : hidden);
          mesh.instanceMatrix.needsUpdate = true;
        });
      });
    } else if (mesh instanceof T.InstancedMesh && mesh.userData.partIds) {
      mesh.frustumCulled = false;
      mesh.userData.partIds.forEach((id: string, index: number) => {
        const matrix = new T.Matrix4();
        mesh.getMatrixAt(index, matrix);
        const point = new T.Vector3().setFromMatrixPosition(matrix);
        const p = parts.get(id) ?? find(point,world.blueprint.parts.filter(b => baseId(b.id) === id));
        const previous = matrix.clone();
        const write = (m: T.Matrix4 | null | undefined) => {
          const next = m === null ? hidden : m ? temp.multiplyMatrices(m,matrix) : matrix;
          if (previous.equals(next)) return;
          previous.copy(next);
          mesh.setMatrixAt(index,next);
          mesh.instanceMatrix.needsUpdate = true;
        };
        attachments.push(() => {
          const m = pose(point,p);
          write(m);
          if (m) motion.track(m,()=>write(m));
        });
      });
    } else if (mesh.userData.partId) {
      const part = parts.get(mesh.userData.partId)!;
      attachments.push(() => { mesh.visible = !replaced.has(part.id); });
    }
  });
  const effects = createImpacts(scene,world.ground.bind(world),()=>world.surfaces);
  let facadeMoved = false;
  const flagFacade = () => { facadeMoved = true; };
  function sync() {
    const start = performance.now();
    facadeMoved = false;
    if (motion.move(world)) {
      if (facadeMoved) facade?.sync(owner);
      world.meshMs = performance.now() - start;
      return;
    }
    replaced.clear();
    for (const id of world.missing) replaced.add(id);
    damaged.clear();
    for (const [id,members] of street) {
      if (!members.some(p=>world.missing.has(p.id) || world.remnants.has(p.id))) continue;
      damaged.add(id.slice(5));
      for (const p of members) if (!world.missing.has(p.id)) {
        for (const box of world.remnants.get(p.id) ?? [p]) pieces.add(box);
      }
    }
    fixed.clear();
    for (const [id,boxes] of world.remnants) {
      if (parts.get(id)?.profile === boxes) continue;
      if (world.missing.has(id) || roadside(id) || road(id) || parts.get(id)?.grid) continue;
      if (structural(parts.get(id)!)) {
        if (boxes.length) fixed.set(id,boxes);
      } else {
        replaced.add(id);
        for (const box of boxes) pieces.add(box);
      }
    }
    moving.clear();
    const supports = new Set<T.Matrix4>();
    for (const d of world.debris) for (const box of d.boxes) {
      if (box.grid) continue;
      if (!structural(box)) {
        replaced.add(box.id);
        pieces.add(box,d.matrix);
        continue;
      }
      if (d.level === 4) continue;
      supports.add(d.matrix);
      if (!moving.has(box.id)) moving.set(box.id,[]);
      moving.get(box.id)!.push({box,matrix:d.matrix});
    }
    for (const matrix of supports) motion.track(matrix,flagFacade);
    walls?.sync(structure.flatMap(p=>world.missing.has(p.id) ? [] : world.remnants.get(p.id) ?? [p]),
      world.debris,motion.track);
    models?.(motion.track);
    pieces.flush();
    for (const update of attachments) update();
    facade?.sync(owner);
    facade?.syncFronts(world);
    signs?.(motion.track);
    pavement();
    world.meshMs = performance.now() - start;
  }
  return {sync, effects, parts};
}
