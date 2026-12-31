import * as T from 'three/webgpu';
import { attribute, normalGeometry, positionGeometry, texture, varying, vec2 } from 'three/tsl';
import type { Part } from '../engine/types';
import type { VisibleWorld } from '../world/state';
import type {Track} from './motion';
import {axes,dimensions} from '../engine/occupancy.ts';

type Finish = 'matte' | 'metal' | 'glass';
const repeat = 16, capacity = 512;

// 槽线、亮棱和颗粒随格子重复；远处由多级纹理消除细线闪烁。
function grain() {
  const unit = 16, side = repeat * unit;
  const pixels = new Uint8Array(side * side * 4);
  let seed = 971;
  const random = () => (seed = Math.imul(seed,1664525) + 1013904223 >>> 0) / 4294967296;
  for (let i=0; i<repeat; i++) for (let j=0; j<repeat; j++) {
    const base = 182 + random()*39;
    for (let y=0; y<unit; y++) for (let x=0; x<unit; x++) {
      const n = ((j*unit+y)*side+i*unit+x)*4;
      const edge = x===unit-1 || y===0 ? .54 : x===0 || y===unit-1 ? 1.18 : 1;
      const value = Math.min(255, (base+(random()-.5)*14)*edge);
      pixels[n] = pixels[n+1] = pixels[n+2] = value;
      pixels[n+3] = 255;
    }
  }
  const map = new T.DataTexture(pixels,side,side);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return map;
}

function finishMaterial(style: Finish, map: T.DataTexture, sections:boolean) {
  const glass = style==='glass';
  const material = style==='matte' ? new T.MeshLambertNodeMaterial() : new T.MeshPhongNodeMaterial({
    shininess: glass ? 88 : 34, specular: glass ? 0xffffff : 0x80868d,
    transparent: glass, opacity: glass ? .52 : 1, depthWrite: !glass,
  });
  // 在单位盒变换之前投影。原始网格坐标不受贪心合并、残骸旋转或再次切削影响。
  const grid = positionGeometry.mul(attribute('cellSize','vec3')).add(attribute('cellCenter','vec3'));
  const axis = normalGeometry.abs();
  const u = grid.x.add(grid.z.sub(grid.x).mul(axis.x));
  const v = grid.y.add(grid.z.sub(grid.y).mul(axis.y));
  const coord = varying(vec2(u,v).div(repeat));
  const tint=texture(map,coord).rgb.mul(1.29).mul(attribute('cellColor','vec3'));
  if (sections) {
    const front=normalGeometry.max(0).dot(attribute('highShade','vec3'));
    const back=normalGeometry.negate().max(0).dot(attribute('lowShade','vec3'));
    material.colorNode=tint.mul(varying(front.add(back)));
  } else material.colorNode=tint;
  return material;
}

function page(scene: T.Scene, style: Finish, material: T.Material, originals?:ReadonlyMap<string,Part>) {
  const geometry = new T.BoxGeometry();
  const size = new T.InstancedBufferAttribute(new Float32Array(capacity*3),3);
  const center = new T.InstancedBufferAttribute(new Float32Array(capacity*3),3);
  const color = new T.InstancedBufferAttribute(new Float32Array(capacity*3),3);
  geometry.setAttribute('cellSize',size);
  geometry.setAttribute('cellCenter',center);
  geometry.setAttribute('cellColor',color);
  const shades=originals ? [-1,1].map(sign=>{
    const attr=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3);
    geometry.setAttribute(sign<0?'lowShade':'highShade',attr);
    return {attr,sign};
  }) : [];
  const mesh = new T.InstancedMesh(geometry,material,capacity);
  mesh.castShadow = mesh.receiveShadow = style!=='glass';
  mesh.name = '试拆体素：'+style;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  scene.add(mesh);
  const boxes: Part[] = [], matrix = new T.Matrix4(), tint = new T.Color();
  const poses: (T.Matrix4 | undefined)[] = [];
  let changed = false;

  function write(slot: number, p: Part, origin: T.Vector3Like, pose?: T.Matrix4) {
    const update = boxes[slot]!==p;
    if (!update && (pose ? poses[slot]?.equals(pose) : !poses[slot])) return;
    matrix.makeScale(p.width,p.height,p.depth).setPosition(p.x,p.y,p.z);
    if (pose) {
      matrix.premultiply(pose);
      (poses[slot] ??= new T.Matrix4()).copy(pose);
    } else poses[slot] = undefined;
    if (update) {
      boxes[slot] = p;
      const pitch = p.grid!.pitch;
      size.setXYZ(slot,p.width/pitch,p.height/pitch,p.depth/pitch);
      center.setXYZ(slot,(p.x-origin.x)/pitch,(p.y-origin.y)/pitch,(p.z-origin.z)/pitch);
      tint.setHex(p.color);
      color.setXYZ(slot,tint.r,tint.g,tint.b);
      // 局部格系的内切面略暗。分盒不改变原表面，也不改材料色或命中体积。
      if (originals) {
        const source=originals.get(p.id)!;
        for (const {attr,sign} of shades) for (const [index,axis] of axes.entries()) {
          const size=dimensions[axis];
          const inset=(source[axis]-p[axis])*sign+(source[size]-p[size])/2;
          attr.setComponent(slot,index,inset>1e-6 ? .56 : 1);
        }
      }
      changed = true;
    }
    mesh.setMatrixAt(slot,matrix);
    mesh.instanceMatrix.needsUpdate = true;
  }
  function flush(count: number) {
    mesh.count = boxes.length = poses.length = count;
    if (changed) size.needsUpdate = center.needsUpdate = color.needsUpdate = true;
    if (changed) for (const {attr} of shades) attr.needsUpdate=true;
    changed = false;
  }
  function dispose() {
    scene.remove(mesh);
    mesh.dispose();
    geometry.dispose();
  }
  return {write,flush,dispose};
}

export function modelView(scene: T.Scene, world: VisibleWorld, parts:ReadonlyMap<string,Part>): (track?:Track) => void {
  const origins = new Map<string,T.Vector3>();
  for (const p of world.blueprint.parts) if (p.grid && !origins.has(p.grid.group)) {
    origins.set(p.grid.group,new T.Vector3(p.x-p.width/2,p.y-p.height/2,p.z-p.depth/2));
  }
  if (!origins.size) return () => {};
  const originals=world.blueprint.parts.some(p=>p.grid?.origin) ? parts : undefined;
  const batches = new Map<Finish,{material:T.Material; pages:ReturnType<typeof page>[]; count:number}>();
  let map: T.DataTexture | undefined;
  function add(p: Part, pose?: T.Matrix4, track?:Track) {
    if (!p.grid) return;
    const style = p.material==='glass' || p.material==='metal' ? p.material : 'matte';
    let group = batches.get(style);
    if (!group) {
      group = {material:finishMaterial(style,map ??= grain(),!!originals),pages:[],count:0};
      batches.set(style,group);
    }
    const i = group.count++, index = Math.floor(i/capacity);
    const target = group.pages[index] ??= page(scene,style,group.material,originals);
    const origin = p.grid.origin ?? origins.get(p.grid.group)!;
    target.write(i%capacity,p,origin,pose);
    if (pose) track?.(pose,()=>target.write(i%capacity,p,origin,pose));
  }
  return track => {
    for (const p of world.blueprint.parts) {
      if (world.missing.has(p.id)) continue;
      const remaining = world.remnants.get(p.id);
      if (remaining) for (const box of remaining) add(box);
      else add(p);
    }
    for (const body of world.debris) for (const p of body.boxes) add(p,body.matrix,track);
    for (const [style,group] of batches) {
      const {pages,count} = group;
      while (pages.length > Math.ceil(count/capacity)) pages.pop()!.dispose();
      if (!count) {
        group.material.dispose();
        batches.delete(style);
      }
      for (let i=0;i<pages.length;i++) pages[i].flush(Math.min(capacity,count-i*capacity));
      group.count = 0;
    }
    if (!batches.size && map) {
      map.dispose();
      map = undefined;
    }
  };
}
