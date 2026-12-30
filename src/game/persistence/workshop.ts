import {validateAsset} from '../engine/asset.ts';
import type {VoxelAsset} from '../engine/types.ts';
import {openDatabase} from './database.ts';

export const workshopDb = 'voxel-workshop-v2';
export type Workshop = {id:string; asset:VoxelAsset};

export async function recentModel():Promise<Workshop|undefined> {
  const db = await openDatabase(workshopDb);
  try {
    return await new Promise<Workshop|undefined>((resolve,reject)=>{
      const store = db.transaction('saves').objectStore('saves');
      const asset = store.get('model'), id = store.get('modelId');
      store.transaction.oncomplete = ()=>{
        try {
          resolve(asset.result && {id:id.result,asset:validateAsset(asset.result)});
        } catch (error) { reject(error); }
      };
      store.transaction.onabort = ()=>reject(store.transaction.error);
    });
  } finally { db.close(); }
}

export async function installModel(asset:VoxelAsset) {
  validateAsset(asset);
  const db = await openDatabase(workshopDb);
  try {
    // 仅更新资源键，保留旧版进度。
    await new Promise<void>((resolve,reject)=>{
      const tx = db.transaction('saves','readwrite');
      const store = tx.objectStore('saves');
      tx.oncomplete = ()=>resolve();
      tx.onabort = ()=>reject(new Error('模型保存失败，请检查浏览器可用空间'));
      store.put(asset,'model');
      store.put(crypto.randomUUID(),'modelId');
    });
  } finally { db.close(); }
}
