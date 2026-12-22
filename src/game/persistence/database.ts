import type { SaveSnapshot } from './snapshot.ts';

export type Slot = 'auto' | 'manual' | 'before';
export type Changes = Partial<Record<Slot, SaveSnapshot | null>>;

export function openDatabase(name = 'nyc-orchard-v2') {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore('saves');
    request.onblocked = () => {
      blocked = true;
      reject(new Error('其他窗口占用存档'));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      if (blocked) db.close();
      else resolve(db);
    };
  });
}

export function readSlots(db: IDBDatabase) {
  return new Promise<Record<Slot, unknown>>((resolve, reject) => {
    const tx = db.transaction('saves');
    const store = tx.objectStore('saves');
    const auto = store.get('auto'), manual = store.get('manual'), before = store.get('before');
    tx.oncomplete = () => resolve({ auto: auto.result, manual: manual.result, before: before.result });
    tx.onabort = () => reject(tx.error);
  });
}

// 重建前的备份和新街区的默认进度必须一起提交；单个请求成功不代表事务完成。
export function writeSlots(db: IDBDatabase, changes: Changes, model?:string) {
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('saves', 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    try {
      const store = tx.objectStore('saves');
      if (model) {
        const check = store.get('modelId');
        check.onsuccess = () => { if (check.result !== model) tx.abort(); };
      }
      for (const [slot, snapshot] of Object.entries(changes)) {
        if (snapshot === null) store.delete(slot);
        else store.put(snapshot, slot);
      }
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}
