import {axes,dimensions,type Axis} from './occupancy.ts';
import {assertPitch,pitch} from './pitch.ts';
import type {Part,PartBox} from './types.ts';
import {mergeCells} from './voxelize.ts';

type Point=Pick<PartBox,'x'|'y'|'z'>;
const zero={x:0,y:0,z:0};
const side=16;

// 同一格系内，部件按优先级占格。每个非空块按行存 16 位掩码，空白街区不分配。
export function localGrid(group:string, sources:readonly Part[], origin:Point=zero) {
  const grid={group,pitch,origin};
  const blocks=new Map<string,Uint16Array>();
  const parts:Part[]=[];
  const covered:string[]=[];
  let count=0;
  for (const source of sources) {
    if (source.grid) assertPitch(source.grid.pitch);
    if (source.profile) throw new Error('须先展开实盒轮廓 '+source.id);
    const bounds=(axis:Axis)=>{
      const half=source[dimensions[axis]]/2, center=source[axis];
      if (!Number.isFinite(center+half) || !(half>0)) throw new RangeError('无效实盒 '+source.id);
      const low=Math.round((center-half)/pitch+1e-8), high=Math.round((center+half)/pitch+1e-8);
      // 比格距薄的窗、灯具和饰面也要有实际命中面。
      const start=low===high ? Math.ceil(center/pitch-1e-8)-1 : low;
      return [start,Math.max(1,high-low)];
    };
    const [x,w]=bounds('x'),[y,h]=bounds('y'),[z,d]=bounds('z');
    const mask=new Int32Array(w*h*d);
    let filled=0;
    for (let k=Math.floor(z/side);k*side<z+d;k++)
      for (let j=Math.floor(y/side);j*side<y+h;j++)
        for (let i=Math.floor(x/side);i*side<x+w;i++) {
          const key=i+','+j+','+k;
          let block=blocks.get(key);
          if (!block) blocks.set(key,block=new Uint16Array(side*side));
          const a=Math.max(x-i*side,0), b=Math.min(x+w-i*side,side);
          const bits=(1<<b)-(1<<a);
          for (let r=Math.max(z,k*side);r<Math.min(z+d,(k+1)*side);r++) {
            for (let q=Math.max(y,j*side);q<Math.min(y+h,(j+1)*side);q++) {
              const row=(r-k*side)*side+q-j*side;
              let fresh=bits & ~block[row];
              block[row]|=bits;
              const offset=((r-z)*h+q-y)*w+i*side-x;
              while (fresh) {
                const bit=fresh & -fresh;
                mask[offset+31-Math.clz32(bit)]=1;
                fresh-=bit;
                filled++;
              }
            }
          }
        }
    if (!filled) {covered.push(source.id);continue;}
    count+=filled;
    const {id,kind,role,material,color,materialSource,anchor,protected:locked}=source;
    // 实心游程是网格的无损压缩。此后切削和分裂直接改写这些游程，生成掩码不进入世界状态。
    const runs=filled===mask.length ? [{x:0,y:0,z:0,w,h,d}] :
      mergeCells(mask,[w,h,d],[{material,color}],false);
    for (const run of runs) {
      const a=x+run.x,b=y+run.y,c=z+run.z;
      parts.push({id:id+'@'+[a,b,c].join(','),grid,kind,role,material,color,materialSource,anchor,protected:locked,
        x:origin.x+(a+run.w/2)*pitch,y:origin.y+(b+run.h/2)*pitch,z:origin.z+(c+run.d/2)*pitch,
        width:run.w*pitch,height:run.h*pitch,depth:run.d*pitch});
    }
  }
  return {parts,count,covered};
}

// 传入刚体逆变换后的接触点。格面上的命中向实盒内取值，编号不依赖余料排列或刚体序号。
export function gridCell(box:Part,point:Point) {
  const grid=box.grid;
  if (!grid?.origin) return;
  assertPitch(grid.pitch);
  const local={...zero};
  for (const axis of axes) {
    const half=box[dimensions[axis]]/2;
    const low=box[axis]-half, high=box[axis]+half;
    if (point[axis]<low-1e-7 || point[axis]>high+1e-7) return;
    const inside=Math.max(low+1e-6,Math.min(high-1e-6,point[axis]));
    local[axis]=Math.floor((inside-grid.origin[axis])/pitch+1e-8);
  }
  return {...local,id:grid.group+'@'+[local.x,local.y,local.z].join(','),material:box.material,color:box.color};
}
