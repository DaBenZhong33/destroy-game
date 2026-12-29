import type {Scene} from 'three/webgpu';
import source from '../city/orchard.json';
import {district} from '../city/district';
import {sampleDistrict} from '../city/sample';
import {customScene,walkupScene} from '../city/types';
import {streetSegments} from '../city/streetSegments';
import {streetLayout,exampleOverrides} from '../city/streetLayout';
import {streetArea} from '../gameplay/walk';
import {buildFacades} from '../city/facades';
import {buildStreets} from '../city/streets';
import {buildParked} from '../assets/parked';
import {buildTrees} from '../assets/trees';
import {partition} from '../destruction/structure';
import {buildRooms} from '../rendering/rooms';
import {buildEnvelope} from '../rendering/shell';
import {buildSampleInteriors} from '../interior/assembly';
import {buildApartment} from './apartment';
import {buildShell} from './shell';
import {bladePart} from './blade';
import {roofTower} from './tower';
import {installWindows} from './windows';
import {blueprint} from './state';
import {yard} from './yard';
import {instantiate} from '../engine/instance';
import type {Part,VoxelAsset} from '../engine/types';

export function orchard(scene:Scene) {
  const city = district(source);
  const facade = buildFacades(scene,city.buildings);
  const props:Part[] = [];
  const objects = [...buildStreets(scene,city,props),...buildParked(scene,props),...buildTrees(scene,props)];
  const rooms = buildApartment(), exterior = installWindows(partition(buildShell()));
  buildRooms(scene,rooms);
  buildEnvelope(scene,exterior);
  const initial = blueprint(city,objects,[...partition(rooms),...exterior,...facade.fixtures,...props,...facade.fronts,bladePart,
    roofTower()]);
  return {initial,facade};
}

export function sampleStreet(scene:Scene,custom=false,walkup=false) {
  const {city,plans} = sampleDistrict(source);
  if (custom) city.layout=customScene;
  else if (walkup) city.layout=walkupScene;
  const facade = buildFacades(scene,city.buildings,plans,streetArea(city.layout).limit);
  const props:Part[] = [];
  const layout=streetLayout(city,streetSegments(plans),facade.fronts,custom ? exampleOverrides : undefined);
  const objects = [...buildStreets(scene,city,props,layout),...buildParked(scene,props,layout),...buildTrees(scene,props,layout)];
  const interior=buildSampleInteriors(city.buildings,plans,facade.fronts,city.layout);
  buildRooms(scene,interior.parts);
  const initial = blueprint(city,objects,[...props,...facade.fronts,...interior.parts]);
  return {initial,facade,plans,interior};
}

export function workshop(scene:Scene, asset:VoxelAsset, aspect:number, fov:number) {
  yard(scene);
  const parts = instantiate(asset,{id:'sample',x:0,y:0,z:0});
  const [w,h,d] = asset.size.map(n=>n*asset.pitch);
  const distance = Math.max(h,w/aspect)*.58/Math.tan(fov*Math.PI/360);
  const z = Math.min(8.15,d/2+Math.max(2.25,distance));
  const home = {x:0,y:0,z,yaw:0,pitch:Math.atan2(h/2-1.64,z),grounded:true,vy:0};
  const initial = blueprint({buildings:[],curbs:[],sidewalks:[]},[],parts,{limit:8.6,home});
  return {initial,facade:undefined};
}
