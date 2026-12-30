import {assertPitch} from './pitch.ts';
import type {VoxelAsset} from './types.ts';
import {materials} from './materials.ts';

// 导入预制数据时，先核对格子所有权和边界，再允许创建渲染、物理对象。
export function parseAsset(text:string):VoxelAsset {
  return validateAsset(JSON.parse(text.replace(/^\uFEFF/,'')));
}

export function validateAsset(data: VoxelAsset): VoxelAsset {
  assertPitch(data?.pitch);
  const valid = (n:number) => Number.isInteger(n) && n>0 && n<=60;
  if (!data || typeof data.name!=='string' || !data.name.trim() || data.name.length>256 ||
      !Array.isArray(data.size) || data.size.length!==3 ||
      !data.size.every(valid) || Math.max(...data.size)*data.pitch>6.001 ||
      !Array.isArray(data.boxes) || !data.boxes.length || data.boxes.length>4500)
    throw new Error('体素文件尺寸、精度或盒子数无效');
  const [width,height,depth] = data.size;
  const cells = new Uint8Array(width*height*depth);
  for (const b of data.boxes) {
    if (!b || ![b.x,b.y,b.z].every(n=>Number.isInteger(n) && n>=0) || ![b.w,b.h,b.d].every(valid) ||
        b.x+b.w>width || b.y+b.h>height || b.z+b.d>depth ||
        typeof b.material!=='string' || !Object.hasOwn(materials,b.material) ||
        !Number.isInteger(b.color) || b.color<0 || b.color>0xffffff ||
        [b.anchor,b.protected].some(value=>value!==undefined && typeof value!=='boolean'))
      throw new Error('体素盒越界或材质规则无效');
    for (let z=b.z;z<b.z+b.d;z++) for (let y=b.y;y<b.y+b.h;y++) {
      const i=(z*height+y)*width+b.x;
      for (let x=i;x<i+b.w;x++) {
        if (cells[x]) throw new Error('体素盒不能互相重叠');
        cells[x]=1;
      }
    }
  }
  return data;
}
