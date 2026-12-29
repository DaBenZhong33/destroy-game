import type {Part} from '../engine/types.ts';
import type {Rect} from '../city/structureRecord.ts';
import {center} from './grid.ts';
import {triptych} from './triptych.ts';

export const styles={
  nordic:{id:'nordic',name:'白橡北欧',wall:0xf4f1e7,accent:0x689399,floor:0xd6ac7e,
    ceiling:0xfffefa,trim:0xb48052,pattern:'plank',fabric:0xd46c47},
  loft:{id:'loft',name:'红砖工坊',wall:0xe3dcd1,accent:0x995448,floor:0x878988,
    ceiling:0xd8d7cf,trim:0x334147,pattern:'tile',fabric:0x287672},
  garden:{id:'garden',name:'植物居所',wall:0xe1ead7,accent:0x39715a,floor:0xded6bc,
    ceiling:0xfaf9ed,trim:0x75452d,pattern:'terrazzo',fabric:0xd39942},
  deco:{id:'deco',name:'摩登黄铜',wall:0xf9e8d8,accent:0x28465a,floor:0xa86b48,
    ceiling:0xf9f4ee,trim:0xb78b44,pattern:'parquet',fabric:0xa44762},
} as const;
export type StyleId=keyof typeof styles;
type Style=typeof styles[StyleId];

export const lining=.02;
export function finish(style:Style,parts:Part[],base:number,top:number,bounds:Rect,room?:{id:string;open:boolean}) {
  const extra:Part[]=[];
  for (const p of parts) {
    if (p.kind==='wall') {
      if (p.id.endsWith('/lintel') || p.id.endsWith('/jamb')) {p.color=style.trim; continue;}
      const feature=p.id.endsWith('/wall/2');
      p.color=feature?style.accent:style.wall;
      // 踢脚线从隔墙原实体扣出，保持原有通行净宽。
      extra.push({...p,id:p.id+'/skirting',color:style.trim,height:.1,y:base+.05});
      p.y+=.05;
      p.height-=.1;
    } else if (p.id.endsWith('/door/leaf')) {
      p.color=style.trim;
    } else if (p.material==='fabric' && p.color!==0xfff1db && !p.id.includes('pillow')) {
      p.color=style.fabric;
    }
  }
  const back=parts.find(p=>p.id.endsWith('/wall/2'));
  const {x,z}=center(bounds);
  const id=room?.id??back?.id.slice(0,back.id.lastIndexOf('/wall/'));
  if (!id) throw new Error('装修缺少房间编号');
  // 饰面只占净开间，开放卖场同样保留结构板与分区边界。
  const panel={x,z,width:bounds.x1-bounds.x0-.2,depth:bounds.z1-bounds.z0-.2,height:lining};
  extra.push({...panel,id:id+'/flooring',kind:'fixture',flooring:style.pattern,color:style.floor,
    material:style.pattern==='plank'||style.pattern==='parquet'?'wood':'concrete',y:base+lining/2},
    {...panel,id:id+'/ceiling',kind:'fixture',color:style.ceiling,material:'concrete',y:top-lining/2});
  if (!room?.open) {
    if (!back) throw new Error('封闭房间缺少主题墙 '+id);
    // 壁画贴在主题墙内侧 1 cm 内；开放卖场没有主题墙，不能留下悬空挂画。
    const dx=Math.sign(x-back.x), dz=Math.sign(z-back.z);
    extra.push(...triptych(id,back.x+dx*.055,base+1.58,back.z+dz*.055,back.width>back.depth,style.trim));
  }
  for (const [i,color] of [style.trim,0xfff4c8].entries()) {
    extra.push({id:id+'/light/'+i,kind:'fixture',material:i?'glass':'metal',color,x,z,
      width:i?.68:.74,depth:i?.26:.32,y:top-lining-.025-i*.05,height:.05});
  }
  return [...parts,...extra];
}
