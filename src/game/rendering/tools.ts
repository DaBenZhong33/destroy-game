import * as T from 'three/webgpu';
import { AudioLines, createElement, Grab, Hammer, Hand } from 'lucide';

function hud() {
  const toolbar = document.createElement('div');
  toolbar.id = 'toolbelt';
  toolbar.setAttribute('role', 'group');
  toolbar.setAttribute('aria-label', '工具');
  const buttons = [Hammer, AudioLines, Grab].map((icon, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.title = ['拆解锤', '共振器', '引力夹爪'][i];
    button.setAttribute('aria-label', button.title);
    button.dataset.tool = String(i);
    button.append(createElement(icon));
    toolbar.append(button);
    return button;
  });
  const reticle = document.createElement('div');
  reticle.id = 'reticle';
  reticle.setAttribute('aria-hidden', 'true');
  const use = document.createElement('button');
  use.id = 'use';
  use.type = 'button';
  use.title = '使用工具';
  use.setAttribute('aria-label', use.title);
  use.append(createElement(Hand));
  document.body.append(toolbar, reticle, use);
  let current = -1;
  return (tool: number, canHit: boolean, held: boolean) => {
    if (tool !== current) {
      current = tool;
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(tool === i)));
    }
    reticle.classList.toggle('ready', canHit);
    reticle.classList.toggle('carrying', held);
    use.classList.toggle('ready', canHit || held);
  };
}

const steel = 0x88929a, rubber = 0x283137, yellow = 0xfbb139, copper = 0xea7640;

function models() {
  const tools = [new T.Group(), new T.Group(), new T.Group()];
  const box = new T.BoxGeometry(), tube = new T.CylinderGeometry(1, 1, 1, 16);
  const alloy = new T.MeshPhongMaterial({ shininess: 28, specular: 0x383f45 });
  const glow = new T.MeshBasicMaterial({ color: 0x77e3ff });
  const helper = new T.Object3D();

  // 同种几何的零件共用一批；夹爪单独按转轴开合。
  function assembly(group: T.Group, shape: T.BufferGeometry, material: T.Material = alloy) {
    const matrices: T.Matrix4[] = [], colors: number[] = [];
    return {
      part(color: number, x: number, y: number, z: number, w: number, h: number, d: number, roll = 0, pitch = 0) {
        helper.position.set(x, y, z);
        helper.rotation.set(pitch, 0, roll);
        helper.scale.set(w, h, d);
        helper.updateMatrix();
        matrices.push(helper.matrix.clone());
        colors.push(color);
      },
      finish() {
        const mesh = new T.InstancedMesh(shape, material, matrices.length);
        matrices.forEach((m, i) => {
          mesh.setMatrixAt(i, m);
          mesh.setColorAt(i, new T.Color(colors[i]));
        });
        group.add(mesh);
      },
    };
  }

  const hammer = assembly(tools[0], box);
  const barrel = assembly(tools[0], tube);
  hammer.part(yellow, 0, 0.27, 0, 0.071, 0.79, 0.079);
  hammer.part(rubber, 0, 0.04, 0, 0.091, 0.49, 0.099);
  for (let i = 0; i < 8; i++) hammer.part(0x4a5153, 0, 0.03 * i, 0, 0.096, 0.012, 0.105);
  hammer.part(rubber, 0, 0.537, 0, 0.089, 0.153, 0.096);
  hammer.part(copper, 0, 0.48, 0, 0.093, 0.028, 0.101);
  hammer.part(0x495359, 0, 0.652, 0, 0.346, 0.161, 0.158);
  hammer.part(steel, 0, 0.738, 0, 0.152, 0.014, 0.136);
  hammer.part(yellow, 0, 0.647, 0.081, 0.11, 0.07, 0.008);
  for (let k = -1; k <= 1; k++) hammer.part(rubber, k * 0.027, 0.647, 0.086, 0.012, 0.051, 0.006, -0.44);
  for (const dir of [-1, 1]) {
    barrel.part(rubber, dir * 0.171, 0.652, 0, 0.09, 0.058, 0.09, Math.PI / 2);
    barrel.part(steel, dir * 0.215, 0.652, 0, 0.097, 0.055, 0.097, Math.PI / 2);
    barrel.part(0xc1cace, dir * 0.246, 0.652, 0, 0.083, 0.008, 0.083, Math.PI / 2);
  }
  hammer.finish();
  barrel.finish();

  const resonator = assembly(tools[1], tube), rings = assembly(tools[1], tube, glow);
  resonator.part(rubber, 0, 0.13, 0, 0.077, 0.58, 0.077);
  resonator.part(0xc9d6d4, 0, 0.34, 0, 0.138, 0.27, 0.138);
  resonator.part(0x344754, 0, 0.547, 0, 0.116, 0.23, 0.116);
  for (let i = 0; i < 4; i++) {
    resonator.part(steel, 0, 0.469 + i * 0.056, 0, 0.158, 0.029, 0.158);
    rings.part(0xffffff, 0, 0.495 + i * 0.056, 0, 0.126, 0.017, 0.126);
  }
  resonator.part(rubber, 0, 0.702, 0, 0.172, 0.064, 0.172);
  resonator.part(copper, 0, 0.724, 0, 0.178, 0.014, 0.178);
  resonator.part(steel, 0, 0.191, 0, 0.111, 0.046, 0.111);
  resonator.finish();
  rings.finish();

  const body = assembly(tools[2], box), hub = assembly(tools[2], tube);
  body.part(rubber, 0, 0.112, 0, 0.12, 0.55, 0.134);
  body.part(steel, 0, 0.267, 0, 0.173, 0.16, 0.172);
  body.part(copper, 0, 0.378, 0, 0.278, 0.156, 0.181);
  body.part(rubber, 0, 0.38, 0.092, 0.107, 0.076, 0.008);
  const fingers = [-1, 1].map(dir => {
    const jaw = new T.Group();
    jaw.position.set(dir * 0.093, 0.409, 0);
    const sides = assembly(jaw, box);
    sides.part(0x55616a, dir * 0.045, 0.115, 0, 0.068, 0.257, 0.112, -dir * 0.375);
    sides.part(steel, dir * 0.071, 0.29, 0, 0.073, 0.167, 0.12, dir * 0.32);
    sides.part(yellow, dir * 0.027, 0.368, 0, 0.092, 0.062, 0.129);
    sides.finish();
    hub.part(rubber, dir * 0.093, 0.414, 0, 0.048, 0.203, 0.048, 0, Math.PI / 2);
    hub.part(steel, dir * 0.093, 0.414, 0, 0.028, 0.21, 0.028, 0, Math.PI / 2);
    tools[2].add(jaw);
    return jaw;
  });
  body.finish();
  hub.finish();
  return { tools, fingers, glow };
}

export function createTools(renderer: T.WebGPURenderer, canvas: HTMLCanvasElement) {
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 10);
  camera.position.z = 3;
  const key = new T.DirectionalLight(0xfff1dd, 2.2);
  key.position.set(-2, 4, 3);
  const { tools, fingers, glow } = models();
  scene.add(new T.HemisphereLight(0xecfaff, 0xd2c6b2, 1.9), key, ...tools);
  const updateHud = hud();
  let swingAt = -Infinity, aspect = 0;
  function draw(tool: number, active: boolean, canHit: boolean, held: boolean) {
    updateHud(tool, canHit, held);
    if (aspect !== canvas.width / canvas.height) {
      aspect = canvas.width / canvas.height;
      camera.right = aspect;
      camera.left = -aspect;
      camera.updateProjectionMatrix();
    }
    const now = performance.now();
    const strike = Math.sin(Math.min(1, (now - swingAt) / 243) * Math.PI);
    const size = Math.min(1, aspect * 1.68);
    tools.forEach((group, i) => { group.visible = i === tool; });
    const group = tools[tool];
    group.scale.setScalar(size);
    const anchor = aspect < 0.86 ? 0.435 : 0.715;
    group.position.set(aspect * anchor - strike * Math.min(size * 0.34, aspect * 0.32),
      -1.047 + strike * 0.36 * size, 0);
    group.rotation.set(tool === 0 ? -0.16 : -0.57, tool === 0 ? -0.59 : -0.33,
      (tool === 0 ? 0.31 : 0.39) + strike * 0.65, 'ZXY');
    if (tool === 1) {
      glow.color.set(active ? 0xffd25a : 0x62deeb);
      if (active) group.position.y += 0.017 * Math.sin(now * 0.064);
    }
    if (tool === 2) {
      fingers[0].rotation.z = held ? -0.144 : active ? -0.084 : 0.189;
      fingers[1].rotation.z = -fingers[0].rotation.z;
    }
    // 独立渲染过程清深度、保留街景颜色；主场景的清屏设置不跨帧改变。
    const { autoClear, autoClearColor, autoClearDepth, autoClearStencil } = renderer;
    try {
      renderer.autoClear = renderer.autoClearDepth = true;
      renderer.autoClearColor = renderer.autoClearStencil = false;
      renderer.render(scene, camera);
    } finally {
      Object.assign(renderer, { autoClear, autoClearColor, autoClearDepth, autoClearStencil });
    }
  }
  return { draw, swing() { swingAt = performance.now(); } };
}
