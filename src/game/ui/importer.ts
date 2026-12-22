import { ArrowLeft, Boxes, Building2, createElement, FileBox, Hammer, Play, TowerControl, type IconNode } from 'lucide';
import type { Material, Mesh, Object3D } from 'three/webgpu';
import { disposeModel, exampleModel, loadModel } from '../engine/load';
import { inferMaterial, materials } from '../engine/materials';
import { voxelize } from '../engine/voxelize';
import { parseAsset } from '../engine/asset';
import type { MaterialId, MeshRule, VoxelAsset } from '../engine/types';

const icon = (node: IconNode) => createElement(node, { 'aria-hidden': 'true' });

function addButton(id: string, label: string, node: IconNode) {
  const button = document.createElement('button');
  button.id = id;
  button.type = 'button';
  button.append(icon(node), label);
  return button;
}

// 多个网格可共享同一份材质，规则按网格和材质共同索引，避免误改另一件。
function meshRules(root: Object3D, table: HTMLTableSectionElement) {
  const rules = new Map<Mesh, Map<Material, MeshRule>>();
  const rows = document.createDocumentFragment();
  root.traverse(node => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    const group = new Map<Material, MeshRule>();
    rules.set(mesh, group);
    const parts = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of parts) {
      if (!material || group.has(material)) continue;
      const rule = {...inferMaterial(mesh, material)};
      group.set(material, rule);
      const row = document.createElement('tr');
      const desc = row.insertCell();
      const swatch = document.createElement('i');
      swatch.style.backgroundColor = '#' + rule.color.toString(16).padStart(6,'0');
      const name = rules.size + ' · ' + (mesh.name.trim() || '网格');
      const text = document.createElement('span');
      text.textContent = name;
      const sub = document.createElement('small');
      sub.textContent = material.name === mesh.name && parts.length === 1 ? ''
        : material.name.trim() || (parts.length > 1 ? '材质 ' + group.size : '');
      text.append(sub);
      desc.title = [name, sub.textContent].filter(Boolean).join(' · ');
      desc.append(swatch, text);
      const select = document.createElement('select');
      select.setAttribute('aria-label', desc.title + ' 材料');
      for (const [id, info] of Object.entries(materials)) select.add(new Option(info.label, id));
      select.value = rule.material;
      select.onchange = () => { rule.material = select.value as MaterialId; };
      row.insertCell().append(select);
      for (const key of ['anchor','protected'] as const) {
        const label = document.createElement('label');
        const toggle = document.createElement('input');
        toggle.type = 'checkbox';
        toggle.dataset.rule = key;
        toggle.setAttribute('aria-label', desc.title + (key === 'anchor' ? ' 地基' : ' 保护'));
        toggle.checked = !!rule[key];
        toggle.onchange = () => { rule[key] = toggle.checked; };
        label.append(toggle);
        row.insertCell().append(label);
      }
      rows.append(row);
    }
  });
  if (!rows.childElementCount) throw new Error('模型内没有可用的网格。');
  table.replaceChildren(rows);
  return (mesh: Mesh, material: Material) => rules.get(mesh)?.get(material) ?? inferMaterial(mesh,material);
}

export function installImporter(activeName: string | undefined, open: (asset: VoxelAsset | null) => Promise<void>,
                                recent?: { name: string; resume: () => void }) {
  const dialog = document.querySelector('dialog')!;
  const entry = addButton('model-import', '模型工坊', Boxes);
  dialog.querySelector('#home')!.after(entry);
  const panel = document.createElement('section');
  panel.id = 'model-panel';
  panel.hidden = true;
  panel.innerHTML = `
    <header>
      <button id="model-back" title="返回" aria-label="返回"></button>
      <h2 id="model-title">模型工坊</h2>
    </header>
    <div id="model-body">
      <input id="model-file" type="file" accept=".glb,.obj,.stl,.json" hidden>
      <div class="model-pair">
        <button id="model-choose">选择文件</button>
        <button id="model-example">红砖水塔示例</button>
      </div>
      <div id="model-name"></div>
      <div class="model-pair model-scale">
        <label>最长边 <output id="model-size" for="model-length"></output>
          <input id="model-length" type="range" min="1" max="6" value="4" step="0.1">
        </label>
        <label>体素边长
          <select id="model-pitch">
            <option value="0.1">10 厘米</option><option value="0.15">15 厘米</option><option value="0.2">20 厘米</option>
          </select>
        </label>
        <label><input type="checkbox" id="model-solid">实心填充</label>
        <label><input type="checkbox" id="model-foundation" checked>底层锚定</label>
      </div>
      <table hidden>
        <thead><tr><th>网格 / 材质</th><th>材料</th><th>地基</th><th>保护</th></tr></thead>
        <tbody id="model-rules"></tbody>
      </table>
    </div>
    <footer>
      <output id="model-status" role="status"></output>
      <button id="model-start" disabled>开始试拆</button>
      <div id="model-replace" hidden>
        <div class="model-pair">
          <button id="model-cancel">取消</button>
          <button id="model-confirm">确认替换</button>
        </div>
      </div>
    </footer>`;
  dialog.append(panel);
  const get = <E extends HTMLElement = HTMLElement>(id: string) => panel.querySelector<E>('#model-'+id)!;
  const body = get('body'), back = get<HTMLButtonElement>('back'), file = get<HTMLInputElement>('file');
  const length = get<HTMLInputElement>('length'), pitch = get<HTMLSelectElement>('pitch');
  const solid = get<HTMLInputElement>('solid'), foundation = get<HTMLInputElement>('foundation');
  const table = panel.querySelector('table')!, rules = get<HTMLTableSectionElement>('rules');
  const start = get<HTMLButtonElement>('start'), status = get('status'), replace = get('replace');
  const previous = activeName || recent?.name;
  back.prepend(icon(ArrowLeft));
  get('choose').prepend(icon(FileBox));
  get('example').prepend(icon(TowerControl));
  start.prepend(icon(Hammer));
  length.oninput = () => { get('size').textContent = Number(length.value).toFixed(1) + ' 米'; };
  length.dispatchEvent(new Event('input'));

  let current: { root: Object3D; name: string; resolve: ReturnType<typeof meshRules> } | undefined;
  let baked: VoxelAsset | undefined;
  const scale = panel.querySelector<HTMLElement>('.model-scale')!;
  let busy = false;
  function message(text = '', warning = false) {
    status.textContent = text;
    status.classList.toggle('model-warning', warning);
  }
  function update(working = false) {
    busy = working;
    body.inert = working || !replace.hidden;
    replace.inert = back.disabled = working;
    start.disabled = working || !(current || baked);
    start.hidden = !replace.hidden;
  }
  function clear() {
    if (current) disposeModel(current.root);
    current = undefined;
    baked = undefined;
    scale.hidden = false;
    rules.replaceChildren();
    table.hidden = true;
    get('name').textContent = 'GLB · OBJ · STL · 体素 JSON　最大 16 MiB';
    replace.hidden = true;
    message();
    update();
  }
  function leave() {
    clear();
    panel.hidden = true;
    dialog.classList.remove('model-open');
    dialog.setAttribute('aria-labelledby','area');
    if (dialog.open) entry.focus();
  }
  function cancel() {
    if (busy) return;
    if (replace.hidden) return leave();
    replace.hidden = true;
    message();
    update();
    start.focus();
  }
  entry.onclick = () => {
    clear();
    dialog.classList.add('model-open');
    dialog.setAttribute('aria-labelledby','model-title');
    panel.hidden = false;
    body.scrollTop = 0;
    back.focus();
  };
  back.onclick = get('cancel').onclick = cancel;
  dialog.addEventListener('close', () => { if (!panel.hidden) leave(); });
  dialog.addEventListener('cancel', event => {
    if (!panel.hidden) { event.preventDefault(); cancel(); }
  });
  // 拦在游戏全局暂停快捷键之前，先退出确认或工坊。
  window.addEventListener('keydown', e => {
    if (!dialog.open || panel.hidden || (e.code !== 'Escape' && e.code !== 'KeyP')) return;
    e.stopPropagation();
    e.preventDefault();
    if (!e.repeat) cancel();
  }, true);
  if (activeName) {
    const city = addButton('model-city','返回街区',Building2);
    const error = document.createElement('output');
    error.id = 'model-city-error';
    entry.after(city,error);
    city.onclick = async () => {
      error.textContent = '';
      city.disabled = true;
      try { await open(null); }
      catch { error.textContent = '未能返回街区，当前模型已保留。'; }
      finally { city.disabled = false; }
    };
  } else if (recent) {
    const resume = addButton('model-recent','继续试拆',Play);
    const title = document.createElement('span');
    title.title = title.textContent = recent.name;
    resume.append(title);
    resume.onclick = recent.resume;
    body.prepend(resume);
  }

  async function load(source?: File) {
    if (busy) return;
    clear();
    update(true);
    message('正在读取模型…');
    let root: Object3D | undefined;
    try {
      if (source && !/\.(glb|obj|stl|json)$/i.test(source.name)) throw new Error('仅支持 GLB、OBJ、STL 和体素 JSON 文件。');
      if (source && source.size > 16*1024*1024) throw new Error('文件超过 16 MiB。');
      if (source && /\.json$/i.test(source.name)) {
        baked = parseAsset(await source.text());
        get('name').textContent = baked.name+' · '+baked.size.join(' × ')+' · '+(baked.pitch*100)+' 厘米';
        scale.hidden = true;
        return;
      }
      root = source ? await loadModel(source.name, await source.arrayBuffer()) : exampleModel();
      const name = source?.name ?? '红砖水塔';
      current = {root, name, resolve: meshRules(root, rules)};
      get('name').textContent = name;
      table.hidden = false;
      message();
    } catch (error) {
      if (root) disposeModel(root);
      message(error instanceof Error ? error.message : '无法读取该模型。', true);
    } finally { update(); }
  }
  get('choose').onclick = () => file.click();
  get('example').onclick = () => load();
  file.onchange = () => {
    const source = file.files?.[0];
    file.value = '';
    if (source) void load(source);
  };
  async function build() {
    if (busy || !(current || baked)) return;
    update(true);
    message('正在生成体素…');
    try {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const asset = baked ?? voxelize(current!.root,{name:current!.name, length: length.valueAsNumber, pitch: Number(pitch.value),
        solid: solid.checked, foundation: foundation.checked, resolve:current!.resolve});
      await open(asset);
      leave();
    } catch (error) {
      replace.hidden = true;
      message(error instanceof Error ? error.message : '生成失败，当前进度未变。', true);
      update();
      start.focus();
    }
  }
  start.onclick = () => {
    if (!previous) return void build();
    message('将替换「' + previous + '」及其试拆进度。街区进度不变。', true);
    replace.hidden = false;
    update();
    get('cancel').focus();
  };
  get('confirm').onclick = build;
}
