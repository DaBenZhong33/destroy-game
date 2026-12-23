import archive from '../../../data/nyc/archive.json' with {type:'json'};
import {sampleScene, type Building, type City} from './types.ts';

type Record = typeof archive.buildings[number];
export type Face = Record['faces'][number];
export type Run = {
  start:number[]; end:number[]; width:number; edges:number[];
};
export type SampleFront = Run & {
  key:string; face:Face; color:string; rows:number[]; doors:number; shops:number; plaque:number;
  style:Style; escape:boolean; height:number; rise:number; cap:number;
};
export type SamplePlan = {record:Record; fronts:SampleFront[]};
export const shopTop = 3.78;
export const addresses = archive.buildings.map(b=>b.address.split(' ')[0]);

// 窗帽、檐口、梯位和雨篷仅为按照片特征设计的模板。颜色与逐层计数优先读档案。
type Style = {
  trim:string; cornice:string; form?:'arch'|'crown'|'carved'|'bay'|'flat'|'glass';
  columns?:number; ladder?:number; awning?:string; sign?:number; shutter?:boolean;
};
const dark = '#373434', limestone = '#cfc2a5', verdigris = '#87a99e';
const plain:Style = {trim:'#a49b8c',cornice:'#5f5850'};
const styles = new Map<string,Style>([
  ['330336/o',{trim:'#804535',cornice:dark,form:'arch',columns:8,awning:'#255048',sign:0}],
  ['330336/r',{trim:'#804535',cornice:dark,form:'arch',awning:'#255048',sign:0}],
  ['719052/o',{trim:'#bed0be',cornice:verdigris,form:'crown',awning:'#323135',sign:6,shutter:true}],
  ['719052/r',{trim:'#bed0be',cornice:verdigris,form:'crown',columns:7,awning:'#323135',sign:8,shutter:true}],
  ['175067/o',{trim:limestone,cornice:'#665f53',form:'carved',awning:'#323942'}],
  ['175067/r',{trim:limestone,cornice:'#665f53',form:'carved',ladder:.29,awning:'#323942'}],
  ['552817/o',{trim:'#b2a18a',cornice:limestone,columns:5,sign:4}],
  ['552817/r',{trim:'#ae9d87',cornice:limestone,ladder:.72,sign:4}],
  ['28458/r',{trim:'#a99273',cornice:'#ae987a',form:'flat'}],
  ['299184/r',{trim:'#512f2a',cornice:dark,form:'arch',ladder:.39}],
  ['510185/o',{trim:limestone,cornice:dark}],
  ['284703/o',{trim:limestone,cornice:'#713e33'}],
  ['93580/r',{trim:'#35563c',cornice:'#284733',form:'arch',ladder:.42,awning:'#bd647e'}],
  ['92850/o',{trim:limestone,cornice:dark}],
  ['731963/r',{trim:'#322e2e',cornice:dark,form:'crown'}],
  ['1158170/o',{trim:'#2f3c42',cornice:'#414b54',form:'glass',columns:10}],
  ['382407/o',{trim:dark,cornice:dark,form:'arch'}],
  ['122442/r',{trim:'#dbceb4',cornice:'#695343',form:'bay'}],
]);

// 只合并同一立面连续且共线的测绘分段。保留凹槽和短边，正外环反向后 u 由左向右。
export function spans(ring:number[][], edges:number[]) {
  const runs:Run[] = [];
  for (const i of edges) {
    const start=ring[i+1],end=ring[i],prior=runs.at(-1);
    const dx=start[0]-end[0],dz=start[1]-end[1];
    const width=Math.hypot(dx,dz);
    if (prior && prior.edges.at(-1)===i-1) {
      const chord=Math.hypot(start[0]-prior.end[0],start[1]-prior.end[1]);
      const offset=Math.abs(dx*(end[1]-prior.end[1])-dz*(end[0]-prior.end[0]))/chord;
      if (offset<=.002 && chord>=prior.width+width-.002) {
        prior.start=start;
        prior.width=chord;
        prior.edges.push(i);
        continue;
      }
    }
    runs.push({start,end,width,edges:[i]});
  }
  return runs.reverse();
}

function plan(record:Record, b:Building):SamplePlan {
  const height=record.height.value, floors=record.floors.value;
  if (height!==b.height || floors<2) throw new Error('实楼高度或层数不符 '+record.id);
  const rise=(height-shopTop)/(floors-1);
  // 在完整楼层交界结束可拆墙，避免上下两种网格在同一个窗洞中重叠。
  const cap=shopTop+Math.ceil((10.5-shopTop)/rise)*rise;
  const fronts=record.faces.flatMap(face=>{
    const key=b.id+'/'+face.id, style=styles.get(key)??plain;
    const color=face.color.value??(face.material.value==='玻璃'?'#526574':'#948c80');
    const known=face.rows.value?.filter((n):n is number=>n!==null)??[];
    const runs=spans(b.rings[0],face.edges);
    return runs.map(run=>{
      const wide=run.width>=3;
      const count=style.columns??known.at(-1)??Math.round(run.width/2);
      const rows=Array.from({length:floors-1},(_,i)=>wide ? (face.rows.value?.[i+1]??count) : 0);
      const shops=wide ? face.shops.value??(style.form==='glass'?0:Math.ceil(run.width/11)) : 0;
      const plaque=28+archive.buildings.indexOf(record);
      const doors=wide ? face.doors.value??Math.max(1,shops) : 0;
      return {...run,key,face,style,color,rows,doors,shops,plaque,escape:wide && face.escape.value===true,
        height,rise,cap};
    });
  });
  return {record,fronts};
}

export function sampleDistrict(source:City) {
  if (archive.scene!==sampleScene) throw new Error('实楼档案版本不符');
  const plans=new Map<string,SamplePlan>();
  const buildings=source.buildings.map(b=>{
    const record=archive.buildings.find(r=>r.pieces[0].key===b.id);
    if (!record) return b;
    plans.set(record.id,plan(record,b));
    return {...b,id:record.id};
  });
  if (plans.size!==archive.buildings.length) throw new Error('实楼未能全部定位');
  return {city:{...source,layout:sampleScene,buildings} as City,plans};
}
