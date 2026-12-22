import type {Part} from '../engine/types.ts';

// 沿出挑方向按格取样。命中和碰撞使用窄薄片，渲染时把每片转回原来的坡度。
export function awningProfile(panel:Part, yaw:number, pitch:number, thickness:number, length:number) {
  const alongZ = Math.abs(Math.cos(yaw))>.5;
  const axis = alongZ ? 'z' : 'x';
  const sign = Math.sign(alongZ ? Math.cos(yaw) : Math.sin(yaw));
  const count = Math.max(1,Math.round(length/.1));
  const size = length*Math.cos(pitch)/count;
  const rotation = (alongZ ? sign : -sign)*pitch;
  const slices:Part[] = [];
  for (let i=0;i<count;i++) {
    const u = length*((i+.5)/count-.5);
    slices.push({...panel, [axis]:panel[axis]+sign*u*Math.cos(pitch), [alongZ?'depth':'width']:size,
      y:panel.y-u*Math.sin(pitch), height:thickness, slope:{axis,rotation}, anchor:i===0});
  }
  return slices;
}

// 存档只记录残块的尺寸和位置；从原薄片取回坡度与包边颜色。
export function sourceSlice(panel:Part, box:Pick<Part,'x'|'y'|'z'|'width'|'height'|'depth'>) {
  return panel.profile?.find(b=>
    2*Math.abs(box.x-b.x)+box.width<=b.width+1e-6 &&
    2*Math.abs(box.y-b.y)+box.height<=b.height+1e-6 &&
    2*Math.abs(box.z-b.z)+box.depth<=b.depth+1e-6) ?? panel;
}
