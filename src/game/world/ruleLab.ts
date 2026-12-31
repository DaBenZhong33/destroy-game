import {pitch} from '../engine/pitch.ts';
import type {BuildingRole, MaterialId, Part} from '../engine/types.ts';
import {blueprint, type ExperimentRule} from './state.ts';

// 两种规则共用同一座试架。格号相对正中的格心，底面高度从试拆场地面起算。
export function ruleLab(rule:ExperimentRule='teardown') {
  const parts:Part[]=[];
  const grid={group:'front/b0-v1',pitch};
  function block(name:string, role:BuildingRole, material:MaterialId, color:number,
                 x:number, bottom:number, w:number, h:number, d:number) {
    const base=role==='foundation';
    parts.push({id:grid.group+'/'+name,kind:'voxel',grid,role,material,color,anchor:base,protected:base,
      x:x*pitch,y:(bottom+h/2)*pitch,z:0,width:w*pitch,height:h*pitch,depth:d*pitch});
  }
  block('base','foundation','concrete',0x69787c,0,-3,33,4,9);
  for (const x of [-9,9]) {
    const side=x<0?'left/':'right/';
    block(side+'foot','column','metal',0x315466,x,1,5,2,5);
    block(side+'lower','column','concrete',0xd9d7c9,x,3,3,10,3);
    block(side+'seat','column','metal',0x315466,x,13,5,1,5);
    block(side+'pin','column','wood',0xff731c,x,14,1,5,1);
    block(side+'cap','column','metal',0x315466,x,19,5,1,5);
    block(side+'upper','column','concrete',0xd9d7c9,x,20,3,8,3);
  }
  block('beam','beam','metal',0x206c73,0,28,29,3,5);
  block('deck','roof','concrete',0xe0dcd0,0,31,31,2,7);
  const home={x:0,y:0,z:2.7,yaw:Math.atan2(.9,2.7),pitch:0,vy:0,grounded:true};
  return blueprint({buildings:[],curbs:[],sidewalks:[]},[],parts,{limit:8.6,home},rule);
}
