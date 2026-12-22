import { createElement, Download, History, RotateCcw, Save, Undo2, Upload, X, type IconNode } from 'lucide';
import { openDatabase, readSlots, writeSlots, type Changes } from './database.ts';
import { validateSnapshot, type SaveSnapshot } from './snapshot.ts';
import { workshopDb } from './workshop.ts';

export { validateSnapshot, type SaveSnapshot };

export interface SaveHooks {
  model?: string;
  capture(): SaveSnapshot;
  apply(snapshot: SaveSnapshot | null): void;
  release(): void;
  stable(): boolean;
  validPart(id: string): boolean;
}

function menu() {
  const dialog = document.querySelector('dialog')!;
  const panel = document.createElement('section');
  panel.id = 'save-menu';
  panel.setAttribute('aria-label', '进度管理');
  dialog.append(panel);
  function button(id: string, label: string, icon: IconNode) {
    const element = document.createElement('button');
    element.id = id;
    element.type = 'button';
    element.append(createElement(icon, { 'aria-hidden': 'true' }), document.createTextNode(label));
    panel.append(element);
    return element;
  }
  const backup = button('save-backup', '手动备份', Save);
  const restore = button('save-restore', '恢复备份', History);
  const download = button('save-export', '导出文件', Download);
  const upload = button('save-import', '导入文件', Upload);
  const reset = button('rebuild', '重建街区', RotateCcw);
  const undo = button('save-undo', '恢复重建前', Undo2);
  const cancel = button('save-cancel', '取消等待', X);
  cancel.hidden = true;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.hidden = true;
  const message = document.createElement('output');
  message.id = 'save-message';
  panel.append(input, message);
  const toast = document.createElement('output');
  toast.id = 'save-toast';
  toast.hidden = true;
  document.body.append(toast);
  let timeout: number;
  function notify(text: string) {
    message.textContent = text;
    toast.textContent = text;
    toast.hidden = dialog.open;
    window.clearTimeout(timeout);
    timeout = window.setTimeout(() => { toast.hidden = true; }, 3400);
  }
  return { dialog, backup, restore, download, upload, reset, undo, cancel, input, notify, message, toast };
}

function exportFile(snapshot: SaveSnapshot) {
  const link = document.createElement('a');
  link.download = '纽约街角-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
  link.href = URL.createObjectURL(new Blob([JSON.stringify(snapshot)], { type: 'application/json' }));
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export async function installSaves(hooks: SaveHooks) {
  const ui = menu();
  const slots: Changes = {};
  let db: IDBDatabase | undefined;
  let dirty = false, busy = true;
  let pending: Promise<void> | undefined;
  let waiting: ((stable: boolean) => void) | undefined;
  const transient = '本地存储不可用，仅本次有效，请导出文件。';
  const failed = '写入失败，已保留原存档。可导出文件。';
  if (hooks.model) ui.reset.lastChild!.textContent = '重建模型';
  const valid = (value: unknown) => validateSnapshot(value, hooks.validPart, hooks.model);
  function buttons() {
    ui.restore.disabled = busy || !slots.manual;
    ui.undo.disabled = busy || !slots.before;
    ui.backup.disabled = ui.download.disabled = ui.upload.disabled = busy;
    ui.reset.disabled = busy && !waiting;
    ui.cancel.hidden = !waiting;
  }
  buttons();
  ui.message.textContent = '自动续玩已开启';
  try {
    db = await openDatabase(hooks.model ? workshopDb : undefined);
    const data = await readSlots(db);
    for (const key of ['manual', 'before', 'auto'] as const) {
      const snapshot = data[key];
      if (snapshot === undefined) continue;
      if (valid(snapshot)) slots[key] = snapshot;
      else ui.notify('存档版本不符或数据损坏，已跳过。');
    }
  } catch {
    db?.close();
    db = undefined;
    ui.notify(transient);
  }
  if (slots.auto) {
    hooks.apply(structuredClone(slots.auto));
    ui.notify('已恢复上次进度');
  }
  busy = false;
  buttons();

  async function commit(changes: Changes) {
    if (db) await writeSlots(db, changes, hooks.model);
    Object.assign(slots, changes);
  }
  function capture() {
    const snapshot = hooks.capture();
    if (!valid(snapshot)) throw new Error('场景状态未通过校验');
    return structuredClone(snapshot);
  }
  function update() {
    if (waiting && hooks.stable()) waiting(true);
    if (!dirty || busy || pending || !db || !hooks.stable()) return;
    dirty = false;
    pending = (async () => {
      try {
        await commit({ auto: capture() });
        if (!dirty) ui.notify('进度已自动保存');
      } catch {
        ui.notify(failed);
      }
    })().finally(() => { pending = undefined; });
  }

  async function command(action: 'backup' | 'export' | 'rebuild' | 'restore', snapshot?: SaveSnapshot) {
    if (busy) return;
    busy = true;
    buttons();
    try {
      hooks.release();
      if (pending) await pending;
      if ((action === 'backup' || action === 'export') && !hooks.stable()) {
        if (!ui.dialog.open) {
          document.exitPointerLock?.();
          ui.dialog.showModal();
        }
        ui.notify('正在等待物体停稳…');
        const stable = await new Promise<boolean>(resolve => {
          waiting = resolve;
          buttons();
        });
        waiting = undefined;
        if (!stable) {
          ui.notify('已取消等待');
          return;
        }
      }
      if (action === 'export') {
        exportFile(capture());
        ui.notify('已导出进度文件');
        return;
      }
      if (action === 'rebuild') {
        // 坍塌中不能抓取半帧存档。优先保留上次落盘的稳定进度，没有则不动旧备份。
        const current = hooks.stable() ? hooks.capture() : undefined;
        const before = current && valid(current) ? structuredClone(current) : slots.auto;
        await commit(before ? { before, auto: null } : { auto: null });
        hooks.apply(null);
      } else if (action === 'backup') {
        const current = capture();
        await commit({ auto: current, manual: current });
      } else {
        if (!snapshot || !valid(snapshot)) {
          ui.notify('存档无效，当前进度未变。');
          return;
        }
        await commit({ auto: snapshot });
        hooks.apply(structuredClone(snapshot));
      }
      dirty = false;
      const result = { backup: '已备份当前进度', rebuild: hooks.model ? '模型已重建' : '街区已重建', restore: '已恢复进度' }[action];
      ui.notify(db ? result : result + '。' + transient);
    } catch {
      ui.notify(failed);
    } finally {
      busy = false;
      buttons();
    }
  }

  async function rebuild() {
    if (waiting) {
      waiting(false);
      await Promise.resolve();
    }
    await command('rebuild');
  }
  ui.backup.onclick = () => command('backup');
  ui.restore.onclick = () => command('restore', slots.manual ?? undefined);
  ui.download.onclick = () => command('export');
  ui.upload.onclick = () => ui.input.click();
  ui.reset.onclick = rebuild;
  ui.undo.onclick = () => command('restore', slots.before ?? undefined);
  ui.cancel.onclick = () => waiting?.(false);
  ui.dialog.addEventListener('close', () => waiting?.(false));
  ui.input.onchange = async () => {
    const file = ui.input.files?.[0];
    ui.input.value = '';
    if (!file) return;
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error('文件过大');
      const value: unknown = JSON.parse(await file.text());
      if (!valid(value)) throw new Error('存档校验失败');
      await command('restore', value);
    } catch {
      ui.notify('存档无效，当前进度未变。');
    }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) update(); });
  function changed() {
    if (!dirty && db && !busy) {
      ui.message.textContent = '等待物体停稳后自动保存';
      ui.toast.hidden = true;
    }
    dirty = true;
  }
  return { changed, update, rebuild };
}
