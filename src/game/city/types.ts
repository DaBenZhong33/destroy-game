export interface Footprint {
  id: string;
  /** 米制 [x, z] 坐标；首环为外轮廓，其余为内孔。 */
  rings: number[][][];
}

export interface Building extends Footprint {
  height: number;
}

export const sampleScene = 'orchard20-5';
export const customScene = 'orchard20-5-demo';
export type StreetScene = 'orchard-1' | typeof sampleScene | typeof customScene;
export const isSample = (layout?:StreetScene) => layout === sampleScene || layout === customScene;

export interface City {
  layout?: StreetScene;
  buildings: Building[];
  sidewalks: Footprint[];
  curbs: { id: string; points: number[][] }[];
}

export interface Obstacle {
  id: string;
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
}
