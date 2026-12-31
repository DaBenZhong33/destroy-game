import * as T from 'three/webgpu';
import { AudioLines, createElement, Focus, Grab, Hammer, Hand } from 'lucide';
import type { resolveTarget } from '../gameplay/target';

type Target = ReturnType<typeof resolveTarget>;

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
  const feedback = document.createElement('span');
  feedback.id = 'tool-feedback';
  feedback.setAttribute('role', 'status');
  function touchButton(id: string, title: string, icon: typeof Hand) {
    const button = document.createElement('button');
    button.id = id;
    button.type = 'button';
    button.title = title;
    button.setAttribute('aria-label', title);
    button.append(createElement(icon));
    return button;
  }
  const use = touchButton('use', '使用工具', Hand);
  const fine = touchButton('fine', '单格精凿', Focus);
  document.body.append(toolbar, reticle, feedback, use, fine);
  let current = -1, carrying = false, releasedUntil = 0;
  return (tool: number, canHit: boolean, held: boolean, hit: boolean, now: number, target: Target) => {
    if (tool !== current) {
      current = tool;
      fine.hidden = tool !== 0;
      carrying = false;
      releasedUntil = 0;
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(tool === i)));
    }
    if (carrying && !held) releasedUntil = now + 450;
    carrying = tool === 2 && held;
    let label = '';
    if (tool === 2) {
      if (carrying) label = '已夹持';
      else if (now < releasedUntil) label = '已松开';
      else if (canHit) label = '可夹取';
      else if (target) label = target.kind === 'debris' ? '残块过大' : '不可夹取';
    } else if (target && !canHit) label = '不可破坏';
    if (label !== feedback.textContent) feedback.textContent = label;
    reticle.classList.toggle('ready', canHit);
    reticle.classList.toggle('carrying', carrying);
    reticle.classList.toggle('hit', hit);
    use.classList.toggle('ready', canHit || carrying);
    fine.classList.toggle('ready', tool === 0 && canHit);
  };
}

const steel = 0x88929a, rubber = 0x283137, yellow = 0xfbb139, copper = 0xea7640;

function models() {
  const tools = [new T.Group(), new T.Group(), new T.Group()];
  const box = new T.BoxGeometry();
  const alloy = new T.MeshPhongMaterial({ shininess: 28, specular: 0x383f45 });
  const glow = new T.MeshBasicMaterial({ color: 0x77e3ff });
  const helper = new T.Object3D();

  // 方块按材质合批；夹爪仍单独按转轴开合。
  function assembly(group: T.Group, material: T.Material = alloy) {
    const matrices: T.Matrix4[] = [], colors: number[] = [];
    return {
      part(color: number, x: number, y: number, z: number, w: number, h: number, d: number) {
        helper.position.set(x, y, z);
        helper.scale.set(w, h, d);
        helper.updateMatrix();
        matrices.push(helper.matrix.clone());
        colors.push(color);
      },
      finish() {
        const mesh = new T.InstancedMesh(box, material, matrices.length);
        matrices.forEach((m, i) => {
          mesh.setMatrixAt(i, m);
          mesh.setColorAt(i, new T.Color(colors[i]));
        });
        group.add(mesh);
      },
    };
  }

  const hammer = assembly(tools[0]);
  hammer.part(yellow, 0, 0.27, 0, 0.071, 0.79, 0.079);
  // 竖屏挥至最高点时，握柄也要延伸到画外。
  hammer.part(rubber, 0, -0.65, 0, 0.091, 1.87, 0.099);
  for (let i = -5; i < 8; i++) hammer.part(0x4a5153, 0, 0.03 * i, 0, 0.096, 0.012, 0.105);
  hammer.part(rubber, 0, 0.537, 0, 0.089, 0.153, 0.096);
  hammer.part(copper, 0, 0.48, 0, 0.093, 0.028, 0.101);
  hammer.part(0x495359, 0, 0.652, 0, 0.346, 0.161, 0.158);
  hammer.part(steel, 0, 0.738, 0, 0.152, 0.014, 0.136);
  hammer.part(yellow, 0, 0.647, 0.081, 0.11, 0.07, 0.008);
  for (let k = -1; k <= 1; k++) for (let i=-1; i<=1; i++) {
    hammer.part(rubber, k*.028+i*.008, .647+i*.016, .086, .014, .016, .006);
  }
  for (const dir of [-1, 1]) {
    hammer.part(rubber, dir*.17, .652, 0, .05, .18, .18);
    hammer.part(steel, dir*.215, .652, 0, .055, .194, .194);
    hammer.part(0xc1cace, dir*.246, .652, 0, .008, .166, .166);
    for (const dy of [-.048,.048]) hammer.part(steel, dir*.113, .652+dy, .082, .021, .021, .014);
  }
  hammer.finish();

  const resonator = assembly(tools[1]), rings = assembly(tools[1], glow);
  resonator.part(rubber, 0, .13, 0, .154, .58, .154);
  resonator.part(0xc9d6d4, 0, .34, 0, .276, .27, .276);
  resonator.part(0x344754, 0, .547, 0, .232, .23, .232);
  resonator.part(rubber, 0, .331, .14, .164, .102, .016);
  for (let i = 0; i < 4; i++) {
    resonator.part(steel, 0, .469+i*.056, 0, .316, .029, .316);
    rings.part(0xffffff, 0, .495+i*.056, 0, .252, .017, .252);
    rings.part(0xffffff, (i-1.5)*.034, .312+i*.006, .15, .02, .025+i*.012, .01);
  }
  resonator.part(rubber, 0, .702, 0, .344, .064, .344);
  resonator.part(copper, 0, .724, 0, .356, .014, .356);
  resonator.part(steel, 0, .735, 0, .244, .012, .244);
  rings.part(0xffffff, 0, .741, 0, .168, .008, .168);
  resonator.part(steel, 0, .191, 0, .222, .046, .222);
  resonator.finish();
  rings.finish();

  const body = assembly(tools[2]);
  body.part(rubber, 0, 0.112, 0, 0.12, 0.55, 0.134);
  body.part(steel, 0, 0.267, 0, 0.173, 0.16, 0.172);
  body.part(copper, 0, 0.378, 0, 0.278, 0.156, 0.181);
  body.part(rubber, 0, 0.38, 0.092, 0.107, 0.076, 0.008);
  const fingers = [-1, 1].map(dir => {
    const jaw = new T.Group();
    jaw.position.set(dir * 0.093, 0.409, 0);
    const sides = assembly(jaw);
    for (let i=0;i<5;i++) sides.part(0x55616a, dir*i*.022, .023+i*.046, 0, .068, .046, .112);
    for (let i=0;i<3;i++) sides.part(steel, dir*(.09-i*.022), .252+i*.044, 0, .073, .044, .12);
    sides.part(yellow, dir * 0.027, 0.368, 0, 0.092, 0.062, 0.129);
    sides.part(rubber, -dir*.021, .368, 0, .015, .048, .116);
    sides.finish();
    body.part(rubber, dir*.093, .414, 0, .096, .096, .203);
    body.part(steel, dir*.093, .414, 0, .056, .056, .21);
    tools[2].add(jaw);
    return jaw;
  });
  body.finish();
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
  // 在物理线程准备期间编译三件工具，避免首切共振器时临时编译发光材质。
  const ready = renderer.compileAsync(scene,camera);
  const updateHud = hud();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const contact = new T.Euler(-.1, -1.22, .6, 'ZXY');
  const face = new T.Vector3(-.246, .652, 0).applyEuler(contact);
  let aspect = 0, striking = -1, started = 0, hit = false;
  let impact: number | undefined = -Infinity;
  let stroke = 0, from = 0;
  function start(tool: number) {
    from = tool === striking ? stroke : 0;
    striking = tool;
    started = performance.now();
    impact = Infinity;
    hit = false;
  }
  function swing(connected: boolean) {
    // 从首个绘制帧开始回弹，避免坍塌计算耗时吞掉命中瞬间。
    impact = undefined;
    hit = connected;
  }
  function reset() {
    striking = -1;
    impact = -Infinity;
    hit = false;
    stroke = 0;
  }
  function draw(tool: number, active: boolean, canHit: boolean, held: boolean, shake: number, target?: Target) {
    if (striking !== -1 && striking !== tool) reset();
    const now = performance.now();
    impact ??= now;
    const elapsed = now - impact;
    const confirmed = hit && elapsed < 100;
    updateHud(tool, canHit, held, confirmed, now, target);
    if (aspect !== canvas.width / canvas.height) {
      aspect = canvas.width / canvas.height;
      camera.right = aspect;
      camera.left = -aspect;
      camera.updateProjectionMatrix();
    }
    const size = Math.min(1, aspect * 1.68);
    tools.forEach((group, i) => { group.visible = i === tool; });
    const group = tools[tool];
    group.scale.setScalar(size);
    const anchor = aspect < 0.86 ? 0.435 : 0.715;
    group.position.set(aspect * anchor, -1.047, 0);
    group.rotation.set(-.57, -.33, .39, 'ZXY');
    const motion = reduced.matches ? .08 : 1;
    if (tool === 0) {
      // 三个固定步加速挥入。击中短停后回弹；挥空则沿弧线继续下扫。
      let follow = 0;
      if (elapsed < 0) {
        const t = Math.min(1, (now - started + 8) / 50);
        stroke = T.MathUtils.lerp(from, .96, t * t);
      } else if (hit) {
        const t = T.MathUtils.clamp((elapsed - 20) / 176, 0, 1);
        stroke = (1 - t) ** 2 * (1 - 2 * t);
      } else {
        const t = Math.min(1, elapsed / 208);
        stroke = 1 - t * t * (3 - 2 * t);
        follow = motion * 4 * t * (1 - t);
      }
      const reach = stroke * motion;
      // 以打击面而非握柄定位，宽屏和竖屏都落在准星右下方。
      group.position.x = T.MathUtils.lerp(group.position.x, (.068 - face.x) * size, reach);
      group.position.y = T.MathUtils.lerp(group.position.y, (-.112 - face.y) * size, reach) - follow * size * .22;
      group.rotation.set(T.MathUtils.lerp(-.16, contact.x, reach), T.MathUtils.lerp(-.59, contact.y, reach),
        T.MathUtils.lerp(.31, contact.z, reach) + follow * .3, 'ZXY');
    } else if (tool === 1) {
      const t = T.MathUtils.clamp(elapsed / 155, 0, 1);
      const kick = (1 - t) ** 2 * (1 - 2 * t) * motion * (hit ? 1 : .35);
      group.position.x -= kick * size * .12;
      group.position.y += kick * size * .108;
      group.rotation.x -= kick * .12;
      glow.color.set(confirmed ? 0xffd25a : active ? 0xbaffff : 0x62deeb);
    } else {
      fingers[0].rotation.z = held ? -0.144 : active ? -0.084 : 0.189;
      fingers[1].rotation.z = -fingers[0].rotation.z;
    }
    // 冲击只震动手持工具，主相机始终对准命中射线。
    group.position.y += shake * size;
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
  return { ready, draw, start, swing, reset };
}
