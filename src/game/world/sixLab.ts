import {Blocks} from '../assets/facadeGeometry.ts';
import source from '../city/orchard.json' with {type:'json'};
import {sampleDistrict} from '../city/sample.ts';
import {sampleFacade} from '../city/sampleFacade.ts';
import {localGrid} from '../engine/localGrid.ts';
import {pitch} from '../engine/pitch.ts';
import type {Part} from '../engine/types.ts';
import {buildSampleInteriors} from '../interior/assembly.ts';
import {frontage} from './frontage.ts';
import {blueprint} from './state.ts';

const site='b15298-v1';

// 表面先占同一格，避免把薄饰面埋进楼板。其余沿用样楼的柱优先和蓝图次序。
function priority(p:Part) {
  if (p.flooring || p.id.endsWith('/ceiling')) return 0;
  if (p.role==='column') return 1;
  if (p.pixels) return 2;
  return 3;
}

export function sixSources() {
  const {city,plans}=sampleDistrict(source);
  const building=city.buildings.find(b=>b.id===site)!,plan=plans.get(site)!;
  const layer=frontage();
  sampleFacade(new Blocks(),layer,building,plan);
  const interior=buildSampleInteriors([building],new Map([[site,plan]]),layer.fronts,city.layout);
  // 平移至试拆场中心，沿用独立样楼的局部原点。基础顶面为地面。
  return [...layer.fronts,...interior.parts].sort((a,b)=>priority(a)-priority(b)).map(p=>{
    const base=p.role==='foundation';
    // 梯级原有半格搭接，向下补足一格，取整时保留相邻踏步的共面，踏面标高不变。
    const extra=p.kind==='step' && !p.id.endsWith('/step/1') ? pitch/2 : 0;
    return {...p,x:p.x+21,y:p.y-extra/2,z:p.z+45,height:p.height+extra,anchor:base,protected:base};
  });
}

export const sixSpots={
  wall:{x:15.5,y:0,z:2.15,yaw:Math.PI/2,pitch:0},
  slab:{x:3.75,y:3.8,z:.35,yaw:Math.PI/2,pitch:-Math.atan2(1.64,.6)},
  room:{x:-12.35,y:.2,z:-1.65,yaw:0,pitch:0},
};

export function sixLab() {
  const {parts}=localGrid(site,sixSources());
  const home={...sixSpots.wall,vy:0,grounded:true};
  return blueprint({buildings:[],curbs:[],sidewalks:[]},[],parts,{limit:22,home},'teardown');
}
