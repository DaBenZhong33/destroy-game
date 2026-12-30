import type {Material, Mesh, MeshStandardMaterial} from 'three/webgpu';
import type {MaterialId, MeshRule} from './types.ts';

// 半径、进深单位为米。密度用于掉落件的质量和撞击能量。
export const materials = {
  concrete: {label:'混凝土', hardness:5, radius:.19, depth:.064, density:480, color:0xabaea8},
  brick: {label:'砖石', hardness:4, radius:.295, depth:.092, density:340, color:0xb95f42},
  wood: {label:'木材', hardness:3, radius:.36, depth:.165, density:145, color:0xc18c52},
  metal: {label:'金属', hardness:6, radius:.105, depth:.048, density:740, color:0x84969c},
  glass: {label:'玻璃', hardness:2, radius:.44, depth:.21, density:225, color:0x8bd5da},
  fabric: {label:'织物', hardness:1, radius:.51, depth:.28, density:52, color:0xdaa84e},
};
const keywords: [MaterialId,RegExp][] = [
  ['glass', /玻璃|glass|window|glazing/i],
  ['metal', /钢|铁|金属|铝|steel|iron|metal|alumin|copper/i],
  ['wood', /木|wood|timber|oak|plank|plywood/i],
  ['brick', /砖|brick|masonry/i],
  ['fabric', /织物|布|fabric|cloth|textile/i],
  ['concrete', /混凝土|水泥|石材|concrete|cement|stone/i],
];
export function inferMaterial(mesh:Mesh, source:Material): MeshRule {
  const m = source as MeshStandardMaterial;
  const match = (text:string) => keywords.find(([,re])=>re.test(text))?.[0];
  const named = match(source.name) ?? match(mesh.name);
  const material = named ??
    (m.transparent && m.opacity < .85 ? 'glass' : m.metalness>.55 ? 'metal' : 'concrete');
  const materialSource = named ? 'name' : m.transparent && m.opacity < .85 ? 'transparent' :
    m.metalness>.55 ? 'metalness' : 'default';
  const color = m.color?.getHex();
  return {material, materialSource, color:color == null || color===0xffffff ? materials[material].color : color};
}
