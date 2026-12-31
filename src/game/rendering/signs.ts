import * as T from 'three/webgpu';
import {Surfaces, type SignFace} from '../assets/facadeGeometry.ts';
import {tileBounds} from '../assets/facadeTextures.ts';
import type {ApartmentPart as Part} from '../world/apartment.ts';
import {bladePart} from '../world/blade.ts';
import type {VisibleWorld} from '../world/state.ts';
import type {Track} from './motion';

const white = new T.Color(0xffffff);

function bladeFaces(part:Part):SignFace[] {
  const [x,y,w,h] = tileBounds(13);
  // 与完好侧招 BoxGeometry 的正、负 X 面一致，两侧从各自左边向右读。
  return [-1,1].map(side=>({
    x:part.x+side*part.width/2, z:part.z, bottom:part.y-part.height/2,
    width:part.depth, height:part.height, horizontal:false, direction:-side,
    u0:(x+3)/2048, v0:1-(y+h-3)/2048, u1:(x+w-3)/2048, v1:1-(y+3)/2048,
  }));
}

function clip(batch:Surfaces, face:SignFace, original:Part, box:Part) {
  const {horizontal,direction,width,height,bottom,u0,v0,u1,v1} = face;
  const along = horizontal ? 'x' : 'z', normal = horizontal ? 'z' : 'x';
  const thickness = horizontal ? 'depth' : 'width';
  const outward = horizontal ? direction : -direction;
  // 只保留原漆面，凹坑底部和新断面不带文字。
  if (outward*(box[normal]-original[normal])+box[thickness]/2 < original[thickness]/2-1e-6) return;
  const half = (horizontal ? box.width : box.depth)/2;
  const center = width/2 + direction*(box[along]-face[along]);
  const l = Math.max(0,center-half), r = Math.min(width,center+half);
  const b = Math.max(bottom,box.y-box.height/2), t = Math.min(bottom+height,box.y+box.height/2);
  if (r-l<1e-6 || t-b<1e-6) return;
  const u = (offset:number)=>u0+(u1-u0)*offset/width;
  const v = (y:number)=>v0+(v1-v0)*(y-bottom)/height;
  const left = face[along]+direction*(l-width/2), right = left+direction*(r-l);
  const plane = face[normal];
  batch.quad(horizontal?left:plane,horizontal?plane:left,horizontal?right:plane,horizontal?plane:right,
    b,t-b,white,undefined,[u(l),v(b),u(r),v(t)]);
}

export function shopSigns(scene:T.Scene, world:VisibleWorld, parts:ReadonlyMap<string,Part>,
                          signs:ReadonlyMap<string,SignFace>, frontSigns:ReadonlyMap<string,SignFace>, atlas:T.Texture) {
  const faces = new Map<string,SignFace[]>();
  for (const [id,face] of [...signs,...frontSigns]) faces.set(id,[face]);
  const fixed = new Set(signs.keys());
  const blade = parts.get(bladePart.id);
  if (blade) {
    fixed.add(blade.id);
    faces.set(blade.id,bladeFaces(blade));
  }
  type Print = ReturnType<Surfaces['add']>;
  const cache = new Map<Part[],Print>();
  const used = new Set<Part[]>();
  function show(boxes:Part[], pose?:T.Matrix4, track?:Track) {
    used.add(boxes);
    if (!cache.has(boxes)) {
      const batch = new Surfaces();
      for (const box of boxes) {
        const prints = faces.get(box.id);
        if (prints) for (const face of prints) clip(batch,face,parts.get(box.id)!,box);
      }
      cache.set(boxes,batch.add(scene,atlas,'店招残留字面',false));
    }
    const mesh = cache.get(boxes);
    if (mesh && pose) {
      mesh.matrixAutoUpdate = false;
      const update = () => {
        mesh.matrix.copy(pose);
        mesh.matrixWorldNeedsUpdate = true;
      };
      update();
      track?.(pose,update);
    }
  }
  return (track?:Track) => {
    used.clear();
    // 周边楼房的固定切口已经由 syncFronts 绘制，脱落后才交给这里。
    for (const id of fixed) {
      const boxes = world.remnants.get(id);
      if (boxes?.length && !world.missing.has(id)) show(boxes);
    }
    for (const d of world.debris) {
      if (d.boxes.some(b=>faces.has(b.id))) show(d.boxes,d.matrix,track);
    }
    for (const [boxes,mesh] of cache) if (!used.has(boxes)) {
      cache.delete(boxes);
      if (!mesh) continue;
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  };
}
