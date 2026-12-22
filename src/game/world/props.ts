import type { ApartmentPart } from './apartment.ts';

// 子件编号只在物件内递增。调整另一处街景的建造顺序不影响存档。
export function propBoxes(parts: ApartmentPart[] | undefined, id: string, ox = 0, oz = 0, yaw = 0) {
  let index = 0;
  // 街具和车辆沿街道正交放置，取整避免九十度旋转后的接缝误差。
  const c = Math.round(Math.cos(yaw)), s = Math.round(Math.sin(yaw));
  function box(x: number, y: number, z: number, w: number, h: number, d: number,
               color: number, material: ApartmentPart['material'] = 'metal') {
    parts?.push({ id: `prop/${id}/${index++}`, kind: 'fixture', material, color,
      x: ox + c*x + s*z, y, z: oz + c*z - s*x, width: s ? d : w, height: h, depth: s ? w : d });
  }
  return {id, box, get lastId() {return `prop/${id}/${index-1}`;}};
}
