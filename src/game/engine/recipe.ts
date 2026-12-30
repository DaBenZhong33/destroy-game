import {pitch as fixedPitch} from './pitch.ts';
import type {Object3D} from 'three/webgpu';
import {inferMaterial, materials} from './materials.ts';
import {voxelize} from './voxelize.ts';
import type {MeshRule,Region} from './types.ts';

export type Recipe = {
  length?: number;
  pitch?: number;
  foundation?: boolean;
  solid?: boolean;
  byMaterial?: Record<string,Partial<MeshRule>>;
  byMesh?: Record<string,Partial<MeshRule>>;
  regions?: Region[];
};

function checkRule(rule:Partial<MeshRule>) {
  if (!rule || typeof rule!=='object' || Object.keys(rule).some(k=>!['material','color','anchor','protected'].includes(k)) ||
      (rule.material!==undefined && !Object.hasOwn(materials,rule.material)) ||
      (rule.color!==undefined && (!Number.isInteger(rule.color) || rule.color<0 || rule.color>0xffffff)) ||
      (rule.anchor!==undefined && typeof rule.anchor!=='boolean') ||
      (rule.protected!==undefined && typeof rule.protected!=='boolean')) throw new Error('模型材质或支撑规则无效');
}

// 编辑器、程序生成的场景和离线构建共享一套规则。区域的优先级最高。
export function bake(root:Object3D,name:string,recipe:Recipe={}) {
  const {length=4,pitch=fixedPitch,foundation=true,solid=false,byMaterial={},byMesh={},regions=[]} = recipe;
  if (typeof length!=='number' || typeof foundation!=='boolean' || typeof solid!=='boolean' ||
      !Array.isArray(regions)) throw new Error('模型配置无效');
  for (const rule of [...Object.values(byMaterial),...Object.values(byMesh)]) checkRule(rule);
  for (const region of regions) checkRule(region.set);
  return voxelize(root,{name,length,pitch,solid,foundation,regions,resolve(mesh,material) {
    return {...inferMaterial(mesh,material),
      ...(Object.hasOwn(byMaterial,material.name) && byMaterial[material.name]),
      ...(Object.hasOwn(byMesh,mesh.name) && byMesh[mesh.name])};
  }});
}
