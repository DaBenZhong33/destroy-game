import type {Material, Mesh} from 'three/webgpu';

export type MaterialId = 'wood' | 'metal' | 'glass' | 'brick' | 'concrete' | 'fabric';
export type BuildingRole = 'foundation' | 'ground' | 'wall' | 'column' | 'beam' | 'slab' | 'roof'
  | 'door' | 'window' | 'trim';
export type MeshRule = {
  material: MaterialId;
  color: number;
  materialSource?: 'name' | 'transparent' | 'metalness' | 'default' | 'scene-default' | 'explicit';
  anchor?: boolean;
  protected?: boolean;
};
export type Region = {
  min: [number,number,number];
  max: [number,number,number];
  set: Partial<MeshRule>;
};
export type BakeOptions = {
  name: string;
  length: number;
  pitch: number;
  solid: boolean;
  foundation: boolean;
  regions?: Region[];
  resolve: (mesh: Mesh, material: Material) => MeshRule;
};

// 资源仅含整数格、材质和规则，不保留 Three 对象、地图编号或预制断裂面。
export type VoxelBox = MeshRule & {x:number; y:number; z:number; w:number; h:number; d:number};
export type VoxelAsset = {
  name: string;
  pitch: number;
  size: [number,number,number];
  boxes: VoxelBox[];
};

export type PartBox = {x:number;y:number;z:number;width:number;height:number;depth:number};

export interface Part extends MeshRule {
  id: string;
  role?: BuildingRole;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  kind: 'floor' | 'wall' | 'step' | 'rail' | 'fixture' | 'furniture' | 'voxel';
  grid?: {group:string; pitch:number; origin?:{x:number;y:number;z:number}};
  profile?: Part[];
  // 门洞独立于已侧开的门扇，入口定位不再取门扇的实际占地。
  doorway?: PartBox;
  // 仅用于挂画贴图，不参与占格与碰撞。
  pixels?: Part[];
  pixelPitch?: number;
  flooring?: 'plank' | 'tile' | 'terrazzo' | 'parquet';
  slope?: {axis:'x'|'z'; rotation:number};
}
