import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const graphite = 0x242a32, rubber = 0x171a1f, alloy = 0x596471, steel = 0x9da9b2;
const yellow = 0xffb509, orange = 0xf05620, blue = 0x127799;
const halfPi = Math.PI / 2;

// Merge each rigid component once. Even a detailed tool has only a few draw calls.
function kit() {
  const parts = [];
  function add(source, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    const g = source.index ? source.toNonIndexed() : source;
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const base = new T.Color(color), n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; ++i) base.toArray(colors, i * 3);
    g.setAttribute('color', new T.BufferAttribute(colors, 3));
    parts.push(g);
  }
  function box(x, y, z, w, h, d, color, bevel = 0, rz = 0, ry = 0, rx = 0) {
    const shape = bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new T.BoxGeometry(w, h, d);
    add(shape, color, x, y, z, rx, ry, rz);
  }
  function ring(y, top, bottom, height, color, sides = 16, x = 0, z = 0, rx = 0) {
    add(new T.CylinderGeometry(top, bottom, height, sides), color, x, y, z, rx);
  }
  function bolt(x, y, z, r = .043) {
    ring(y, r * 1.35, r * 1.35, .016, rubber, 12, x, z, halfPi);
    ring(y, r, r, .024, steel, 6, x, z + .01, halfPi);
    ring(y, r * .52, r * .52, .008, graphite, 6, x, z + .024, halfPi);
  }
  function finish() {
    const mesh = new T.Mesh(mergeGeometries(parts), new T.MeshPhongMaterial({
      vertexColors: true, specular: 0x393c42, shininess: 64
    }));
    for (const part of parts) part.dispose();
    return mesh;
  }
  return {box, ring, bolt, finish};
}

function badge(parent, text, x, y, z, width, height, fg, bg) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 384, 128);
  ctx.fillStyle = fg;
  ctx.font = '1000 97px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(text, 192, 98, 337);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const decal = new T.Mesh(new T.PlaneGeometry(width, height), new T.MeshBasicMaterial({map}));
  decal.position.set(x, y, z);
  parent.add(decal);
}

function handle(b, color) {
  b.box(0, -1.47, 0, .245, 2.48, .205, color, .052);
  b.box(0, -1.16, -.105, .215, .89, .032, 0x493e27, .012);
  b.box(0, -2.24, 0, .287, 1.15, .253, rubber, .068);
  for (let i = 0; i < 11; ++i) {
    b.box(0, -1.765 - i * .095, 0, .294, .053, .268, graphite, .022, -.035);
  }
  b.box(0, -1.685, 0, .3, .09, .269, graphite, .026);
  b.box(0, -2.79, 0, .314, .065, .276, color, .027);
  b.box(0, -2.855, 0, .32, .089, .278, graphite, .028);
}

function hammer() {
  const b = kit();
  handle(b, yellow);
  b.box(0, -.555, 0, .393, .62, .337, rubber, .06);
  for (let i = 0; i < 5; ++i) {
    b.box(0, -.479 - i * .083, 0, .415 - .015 * i, .055, .36 - .01 * i, 0x33373b, .019);
  }
  b.box(0, -.873, 0, .364, .057, .32, yellow, .021);
  b.box(0, -.916, 0, .32, .048, .285, rubber, .02);
  for (let i = 0; i < 3; ++i) b.box(0, -1.043 - .132 * i, .105, .194, .068, .009, graphite, 0, -.38);
  b.box(0, 0, 0, 1.78, .585, .55, graphite, .084);
  b.box(0, 0, 0, .68, .69, .629, 0x30363d, .074);
  b.box(0, .35, 0, .322, .075, .255, alloy, .032);
  b.box(0, .393, 0, .233, .019, .096, rubber, .008);
  for (const s of [-1, 1]) {
    b.box(.44 * s, 0, 0, .204, .606, .572, 0x485059, .044);
    b.box(.588 * s, 0, 0, .118, .659, .615, yellow, .029);
    b.box(.711 * s, 0, 0, .146, .679, .646, 0x272c33, .052);
    b.box(.854 * s, 0, 0, .228, .698, .67, 0x4a515b, .068);
    b.box(.973 * s, 0, 0, .113, .66, .631, steel, .052);
    b.box(1.023 * s, 0, 0, .026, .55, .51, 0x737b83, .01);
    for (let i = -2; i <= 2; ++i) {
      b.box(1.037 * s, i * .082, 0, .004, .009, .44, 0x505967);
    }
    for (const top of [-1, 1]) b.bolt(s * .228, top * .221, .315, .03);
  }
  b.box(0, 0, .31, .584, .292, .042, rubber, .021);
  const model = b.finish();
  badge(model, '5 KG', 0, 0, .333, .497, .19, '#ffbb22', '#1b1e21');
  return model;
}

function resonator() {
  const b = kit();
  handle(b, blue);
  b.ring(-.84, .244, .19, .24, rubber);
  b.ring(-.705, .356, .256, .109, steel);
  b.ring(-.55, .38, .356, .208, graphite);
  b.ring(-.42, .459, .459, .103, blue);
  b.ring(.01, .287, .287, .83, 0x113346);
  for (let i = 0; i < 7; ++i) {
    b.ring(-.327 + i * .112, .358, .358, .075, 0x3ff5ff);
    b.ring(-.28 + i * .112, .39, .39, .035, 0x21779c);
  }
  for (const s of [-1, 1]) {
    b.box(.413 * s, -.003, 0, .165, .988, .264, graphite, .038);
    b.box(.449 * s, .006, .051, .123, .772, .22, blue, .026);
    b.box(.454 * s, 0, .165, .044, .467, .011, 0xa3ffff);
    for (const t of [-1, 1]) b.bolt(s * .443, t * .314, .167, .032);
  }
  b.ring(.414, .456, .456, .129, graphite);
  b.ring(.498, .375, .44, .072, blue);
  b.ring(.54, .34, .358, .035, steel);
  b.ring(.581, .234, .294, .053, rubber);
  b.ring(.605, .198, .215, .045, 0x40faff);
  b.box(0, -.542, .339, .43, .205, .103, 0x1c222b, .028);
  const model = b.finish();
  badge(model, 'R-02', 0, -.538, .395, .344, .135, '#81ffff', '#132729');
  return model;
}

function claw() {
  const b = kit();
  handle(b, orange);
  b.ring(-.849, .306, .195, .24, rubber);
  b.box(0, -.567, 0, .836, .523, .546, graphite, .092);
  b.box(0, -.456, 0, 1.045, .27, .585, orange, .061);
  b.box(0, -.236, 0, .665, .208, .458, rubber, .065);
  b.ring(-.111, .26, .26, .083, 0xffb511);
  b.ring(-.038, .165, .237, .069, 0xffef82);
  b.box(0, -.493, .276, .484, .258, .106, graphite, .038);
  const model = b.finish();
  badge(model, 'G-03', 0, -.49, .333, .354, .132, '#ffdb93', '#181e28');
  const jaws = [];
  for (const s of [-1, 1]) {
    const p = kit();
    p.box(s * .183, .294, 0, .22, .808, .39, orange, .045, -.531 * s);
    p.box(s * .181, .297, .196, .106, .535, .035, graphite, .014, -.531 * s);
    p.box(s * .28, .775, 0, .213, .565, .328, graphite, .046, .37 * s);
    p.box(s * .306, .736, .162, .123, .304, .045, steel, .017, .37 * s);
    p.box(s * .123, 1.025, 0, .29, .145, .328, orange, .025, .34 * s);
    p.box(s * .036, 1.051, 0, .083, .123, .336, 0xffdc58, .02, .34 * s);
    p.bolt(0, .017, .192, .098);
    p.bolt(s * .369, .548, .199, .071);
    const jaw = p.finish();
    jaw.position.set(.416 * s, -.259, 0);
    model.add(jaw);
    jaws.push(jaw);
  }
  model.userData.jaws = jaws;
  return model;
}

function glove() {
  const b = kit();
  b.box(1.051, -4.45, -.03, .686, 4.54, .597, 0x2e3846, .121, .377);
  b.box(.314, -2.59, -.011, .723, .321, .646, graphite, .088, .377);
  b.box(.267, -2.487, -.011, .719, .051, .652, yellow, .019, .377);
  b.box(.176, -2.196, -.03, .625, .707, .532, rubber, .138, .138);
  b.box(.262, -2.144, .089, .447, .631, .369, 0x323b45, .1, .08);
  for (let i = 0; i < 4; ++i) {
    const y = -1.884 - i * .159;
    b.box(-.153, y, -.031, .23, .15, .397, 0x1c2026, .058, -.126);
    b.box(-.099, y, .194, .322, .152, .19, i === 0 ? 0x434851 : 0x32373e, .062, -.156);
    b.box(-.047, y - .018, .277, .144, .093, .038, graphite, .015, -.156);
  }
  b.box(.125, -1.95, .237, .234, .451, .229, 0x24292f, .087, .639);
  b.box(.023, -1.794, .163, .211, .32, .213, 0x323840, .086, .379);
  b.box(.199, -2.108, .275, .188, .219, .091, 0x484d55, .035, .571);
  return b.finish();
}

function thumbnails(renderer, scene, models) {
  const size = 224;
  const target = new T.WebGLRenderTarget(size, size);
  target.texture.colorSpace = T.SRGBColorSpace;
  const camera = new T.OrthographicCamera(-2, 2, 2, -2, .1, 20);
  camera.position.z = 8;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const data = ctx.createImageData(size, size);
  const pixels = new Uint8Array(data.data.length);
  const oldTarget = renderer.getRenderTarget();
  const clear = renderer.getClearColor(new T.Color()), alpha = renderer.getClearAlpha();
  renderer.setRenderTarget(target);
  renderer.setClearColor(0, 0);
  for (const model of models) model.visible = false;
  const icons = models.map((model) => {
    model.visible = true;
    model.rotation.set(.23, -.44, -.77, 'ZXY');
    const bounds = new T.Box3().setFromObject(model, true);
    const size3 = bounds.getSize(new T.Vector3());
    const half = Math.max(size3.x, size3.y) * .542;
    bounds.getCenter(camera.position);
    camera.position.z = 8;
    camera.left = camera.bottom = -half;
    camera.right = camera.top = half;
    camera.updateProjectionMatrix();
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
    for (let y = 0; y < size; y++) {
      data.data.set(pixels.subarray(y * size * 4, (y + 1) * size * 4), (size - y - 1) * size * 4);
    }
    ctx.putImageData(data, 0, 0);
    model.visible = false;
    model.rotation.set(0, 0, 0);
    return canvas.toDataURL();
  });
  renderer.setRenderTarget(oldTarget);
  renderer.setClearColor(clear, alpha);
  target.dispose();
  return icons;
}

export function createGear(renderer) {
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .01, 25);
  camera.position.z = 8;
  const key = new T.DirectionalLight(0xfff0d8, 2.35);
  key.position.set(-4, 6, 3);
  const rim = new T.DirectionalLight(0xc4e8ff, 2.3);
  rim.position.set(3, 3, -4);
  scene.add(key, rim, new T.HemisphereLight(0xe7f5ff, 0xffd5b7, 1.74));
  const models = [hammer(), resonator(), claw()];
  const rig = new T.Group();
  rig.add(...models);
  scene.add(rig);
  const icons = thumbnails(renderer, scene, models);
  rig.add(glove());
  let selected = -1, changed = -1;
  function update(index, time, bob, action, aspect, hardness = 0) {
    if (camera.right !== aspect) {
      camera.left = -aspect;
      camera.right = aspect;
      camera.updateProjectionMatrix();
    }
    if (index !== selected) {
      if (selected !== -1) changed = time;
      selected = index;
      models.forEach((m, i) => {m.visible = index === i;});
    }
    const movement = Math.sin(time * 8) * bob;
    const drop = Math.max(0, 1 - (time - changed) * 5) ** 2;
    const swing = Math.sin(action * Math.PI * .8);
    const hit = index === 0 ? swing : 0;
    // The swing reaches the target at action=.625; rebound only on the return stroke.
    const recovery = Math.max(0, 1 - action / .625);
    const rebound = index === 2 || action <= 0 ? 0 :
      Math.min(6, hardness) / 6 * Math.sin(recovery * Math.PI * 2) * (1 - recovery) ** 2;
    const scale = Math.min(.334, aspect * .263);
    const narrow = Math.min(1, Math.max(0, (1.16 - aspect) * 1.6));
    rig.scale.setScalar(scale);
    rig.position.set(
      aspect * (.575 - .18 * narrow - hit * .48 - swing * .073 + .062 * rebound) + .021 * movement,
      -.198 - .13 * narrow - .049 * index - .73 * drop + .005 * Math.sin(time * 2.5)
        + .025 * bob * Math.cos(time * 16) + .088 * swing + .069 * rebound,
      0
    );
    rig.rotation.set(
      .288 + .21 * hit + .112 * swing - .165 * rebound,
      -.634 + .135 * index + .286 * hit,
      .325 - .108 * narrow + .029 * movement + .358 * hit + .2 * drop - .112 * rebound,
      'ZXY'
    );
    const jaws = models[2].userData.jaws;
    jaws[0].rotation.z = -.308 * swing;
    jaws[1].rotation.z = .308 * swing;
  }
  update(0, 0, 0, 0, 16 / 9);
  return {scene, camera, update, icons};
}
