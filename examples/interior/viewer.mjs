import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createElement, Box, Armchair, PanelsTopLeft, ChevronLeft, ChevronRight, Route,
  RotateCcw, RotateCw, Plus, Minus, Scan} from 'lucide';
import {generateFloor} from '../../src/game/interior/plan.ts';
import {catalog} from '../../src/game/interior/furniture.ts';

const el = id => document.getElementById(id);
const icons = {Box, Armchair, PanelsTopLeft, ChevronLeft, ChevronRight, Route, RotateCcw, RotateCw, Plus, Minus, Scan};
for (const node of document.querySelectorAll('i[data-icon]')) {
  node.replaceWith(createElement(icons[node.dataset.icon]));
}
const records = JSON.parse(el('records').textContent);
const record = () => records[el('building').selectedIndex];
const uses = {home:'住宅', shop:'商铺', office:'办公室'};
const materials = {metal:'金属', wood:'木材', brick:'砖', fabric:'织物', glass:'玻璃', concrete:'混凝土'};
const canvas = document.querySelector('canvas');
const renderer = new T.WebGLRenderer({canvas, antialias:true});
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFSoftShadowMap;
const scene = new T.Scene();
scene.background = new T.Color(0xe9efee);
const camera = new T.OrthographicCamera(-1, 1, 1, -1, .01, 200);
const controls = new OrbitControls(camera, canvas);
controls.maxPolarAngle = Math.PI * .485;
controls.minZoom = .65;
controls.maxZoom = 10;
controls.zoomToCursor = true;
const light = new T.DirectionalLight(0xfff7ed, 2.05);
light.position.set(-15, 32, 20);
light.castShadow = true;
light.shadow.mapSize.set(2048, 2048);
light.shadow.bias = -.00035;
const ground = new T.Mesh(new T.PlaneGeometry(300, 300), new T.ShadowMaterial({opacity:.15}));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(light, new T.HemisphereLight(0xffffff, 0xe0edf4, 1.82), ground);
const geometry = new T.BoxGeometry();
const paint = new T.MeshStandardMaterial({roughness:.84});
const ink = new T.MeshBasicMaterial();
const objects = new T.Group();
scene.add(objects);
const bounds = new T.Box3();
const size = new T.Vector3();
let library = false;

function draw() {
  renderer.render(scene, camera);
  const pixels = canvas.clientWidth * camera.zoom / (camera.right - camera.left);
  const step = 10 ** Math.floor(Math.log10(90 / pixels));
  const length = [5, 2, 1].find(n => n * step * pixels <= 90) * step;
  el('scale').style.width = length * pixels + 'px';
  el('scale').textContent = Number(length.toPrecision(2)) + ' 米';
}

function fit(reset) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  // 以投影后的包围盒取景，在竖屏上沿长轴展开，工具栏保留在画面之外。
  const focus = bounds.getCenter(new T.Vector3());
  const angle = reset ? (library ? .57 : .26 + ((w > h) === (size.x > size.z) ? 0 : Math.PI/2))
                      : controls.getAzimuthalAngle();
  const polar = reset ? (library ? 1.13 : .59) : controls.getPolarAngle();
  camera.position.setFromSphericalCoords(65, polar, angle).add(focus);
  camera.zoom = 1;
  controls.target.copy(focus);
  camera.lookAt(focus);
  camera.updateMatrixWorld();
  const projected = bounds.clone().applyMatrix4(camera.matrixWorldInverse).getSize(new T.Vector3());
  const side = el('right').offsetTop !== el('left').offsetTop;
  const scale = Math.min((w - (side ? 90 : 36))/projected.x, (h - (side ? 28 : 110))/projected.y);
  const unit = 1 / Math.max(.01, scale);
  const dx = side ? 22 : 0, dy = side || w < 780 ? 0 : 27;
  Object.assign(camera, {
    left:(dx - w/2)*unit, right:(dx + w/2)*unit, top:(h/2 - dy)*unit, bottom:(-h/2 - dy)*unit,
  });
  camera.updateProjectionMatrix();
  controls.update();
  draw();
}

function batch(boxes, material) {
  const group = new T.InstancedMesh(geometry, material, boxes.length);
  const transform = new T.Matrix4();
  for (const [i, [x, y, z, w, h, d, color]] of boxes.entries()) {
    group.setMatrixAt(i, transform.makeScale(w, h, d).setPosition(x, y, z));
    if (color !== undefined) group.setColorAt(i, new T.Color(color));
  }
  group.castShadow = group.receiveShadow = material === paint;
  objects.add(group);
  return group;
}

function structure(plan, boxes) {
  const palette = {wall:0x526568, column:0x39494c, window:0x71c6e5, door:0xcd743b,
    slab:plan.style.floor, ground:plan.style.floor};
  for (const {box:[x, y, z, w, h, d], role} of record().members) {
    if (!(role in palette)) continue;
    if (role === 'slab' || role === 'ground') {
      if (Math.abs(y+h/2-plan.base) < 1e-6) boxes.push([x, y-plan.base, z, w, h, d, palette[role]]);
      continue;
    }
    const low = Math.max(0, y-h/2-plan.base);
    const high = Math.min(role === 'column' ? 1.1 : .98, y+h/2-plan.base);
    if (high > low + 1e-6) boxes.push([x, (low+high)/2, z, w, high-low, d, palette[role]]);
  }
}

function paths({routes, reserved}) {
  const strips = [];
  for (const points of routes) {
    for (let i=1; i<points.length; i++) {
      const {x, z} = points[i-1], b = points[i];
      strips.push([(x+b.x)/2, .045, (z+b.z)/2, Math.abs(b.x-x)+.085, .012, Math.abs(b.z-z)+.085, 0x087ae3]);
    }
    const end = points.at(-1);
    if (end) strips.push([end.x, .055, end.z, .17, .015, .17, 0x05489b]);
  }
  for (const {type, bounds:{x0,x1,z0,z1}} of reserved) {
    if (type !== 'lift' && type !== 'entry' && type !== 'landing') continue;
    for (const z of [z0,z1]) strips.push([(x0+x1)/2, .018, z, x1-x0, .01, .055, 0xb45217]);
    for (const x of [x0,x1]) strips.push([x, .018, (z0+z1)/2, .055, .01, z1-z0, 0xb45217]);
  }
  if (strips.length) {
    const lines = batch(strips, ink);
    lines.visible = el('routes').ariaPressed === 'true';
    lines.name = 'routes';
  }
}

function refresh() {
  for (const object of objects.children) object.dispose();
  objects.clear();
  const boxes = [];
  let parts, base = 0;
  el('diagnostics').hidden = true;
  if (library) {
    const {name, width, depth, height, clearance, parts:local} = catalog[el('product').value];
    parts = local;
    el('title').textContent = name;
    el('stats').textContent = '宽 ' + width + ' × 深 ' + depth + ' × 高 ' + height + ' 米';
    el('detail').textContent = [parts.length + ' 个部件', '正面净空 ' + clearance + ' 米',
      [...new Set(parts.map(p => materials[p.material]))].join('、')].join(' · ');
  } else {
    const plan = generateFloor(record(), Number(el('level').value), el('use').value || undefined);
    ({parts, base} = plan);
    structure(plan, boxes);
    paths(plan);
    el('title').textContent = uses[plan.use] + (el('use').value ? ' · 测试' : ' · 推断');
    el('stats').textContent = [plan.style.name, '层高 ' + (plan.top - base).toFixed(2) + ' 米', plan.rooms.length + ' 间',
      plan.items.length + ' 件陈设'].join(' · ');
    el('detail').textContent = [...new Set(plan.rooms.map(r => r.name)), '几何预研，未经游戏通行验证'].join(' · ');
    const notes = [...plan.diagnostics];
    if (plan.skipped.length) {
      const reasons = [...new Set(plan.skipped.map(s => s.reason))];
      notes.push('未采用 ' + plan.skipped.length + ' 个候选开间：' + reasons.join('；'));
    }
    el('diagnostics').hidden = !notes.length;
    el('diagnostics').textContent = notes.join('；');
  }
  for (const {id,x,y,z,width,height,depth,kind,color} of parts) {
    if (!library && /\/(light|print)\/\d+$/.test(id)) continue;
    const bottom = y-base-height/2;
    const h = kind === 'wall' ? Math.min(height, .83-bottom) : height;
    if (h > 0) boxes.push([x,bottom+h/2,z,width,h,depth,color]);
  }
  const mesh = batch(boxes, paint);
  mesh.computeBoundingBox();
  const center = mesh.boundingBox.getCenter(new T.Vector3());
  objects.position.set(-center.x, 0, -center.z);
  bounds.copy(mesh.boundingBox).translate(objects.position).getSize(size);
  ground.position.y = bounds.min.y - .001;
  const span = size.length() * .65;
  const distance = light.position.length();
  Object.assign(light.shadow.camera, {left:-span,right:span,top:span,bottom:-span,
    near:distance-span,far:distance+span});
  light.shadow.camera.updateProjectionMatrix();
  fit(true);
  canvas.dataset.ready = 'true';
}

function setMode(model) {
  library = model;
  el('library').ariaPressed = String(model);
  el('layout').ariaPressed = String(!model);
  el('model').hidden = !model;
  el('floor').hidden = el('routes').hidden = model;
  refresh();
}
function levels() {
  const level = el('level');
  const index = Math.min(record().stories.length - 1, level.selectedIndex < 0 ? 1 : level.selectedIndex);
  level.replaceChildren(...record().stories.map(s => new Option(s.level + ' 层', s.level)));
  level.selectedIndex = index;
  refresh();
}
function spin(direction) {
  camera.position.sub(controls.target).applyAxisAngle(camera.up, direction * Math.PI/4).add(controls.target);
  controls.update();
  fit(false);
}
function zoom(factor) {
  camera.zoom = T.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom);
  camera.updateProjectionMatrix();
  draw();
}
function cycle(delta) {
  const pick = el('product');
  pick.selectedIndex = (pick.selectedIndex + delta + pick.length) % pick.length;
  refresh();
}
for (const {id} of records) el('building').add(new Option(id, id));
el('building').value = 'b719052-v1';
for (const [id, model] of Object.entries(catalog)) el('product').add(new Option(model.name, id));
el('building').onchange = levels;
el('level').onchange = el('product').onchange = el('use').onchange = refresh;
el('layout').onclick = () => setMode(false);
el('library').onclick = () => setMode(true);
el('prev').onclick = () => cycle(-1);
el('next').onclick = () => cycle(1);
el('routes').onclick = () => {
  const show = el('routes').ariaPressed === 'false';
  el('routes').ariaPressed = String(show);
  const lines = objects.getObjectByName('routes');
  if (lines) lines.visible = show;
  draw();
};
el('left').onclick = () => spin(-1);
el('right').onclick = () => spin(1);
el('plus').onclick = () => zoom(1.32);
el('minus').onclick = () => zoom(1/1.32);
el('reset').onclick = () => fit(true);
controls.addEventListener('change', draw);
levels();
new ResizeObserver(() => fit(false)).observe(canvas);
