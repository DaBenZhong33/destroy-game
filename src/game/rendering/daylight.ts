import * as T from 'three/webgpu';
import { color, mix, positionWorld, cameraPosition } from 'three/tsl';

export function daylight(scene: T.Scene, renderer: T.WebGPURenderer) {
  const up = positionWorld.sub(cameraPosition).normalize().y;
  scene.backgroundNode = mix(color(0xe4edf2), color(0x488fc7), up.smoothstep(-.09, .76));
  scene.fog = new T.FogExp2(0xc9d8df, .0105);
  const sky = new T.HemisphereLight(0xe6f3ff, 0xffdfce, 1.76);
  const sun = new T.DirectionalLight(0xfff0d5, 2.35);
  sun.position.set(26, 60, -24);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -39, right: 39, top: 39, bottom: -39, near: 1, far: 138 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -.00022;
  sun.shadow.normalBias = .022;
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  scene.add(sky, sun);

  // 数据裁剪线以外仅用无碰撞剪影遮住地平线。
  const panel = document.createElement('canvas');
  panel.width = panel.height = 128;
  const ctx = panel.getContext('2d')!;
  ctx.fillStyle = '#e3e2dd';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) {
    ctx.fillStyle = (x * 11 + y * 7) % 5 ? '#646f78' : '#ccbfa8';
    ctx.fillRect(x * 16 + 3, y * 8 + 2, 10, 5);
  }
  const map = new T.CanvasTexture(panel);
  map.colorSpace = T.SRGBColorSpace;
  const towers = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial({map}), 96);
  const matrix = new T.Matrix4();
  for (let i = 0; i < towers.count; i++) {
    const a = i * Math.PI / 48;
    const h = 14 + (i * 71 % 24) + (i % 13 === 0 ? 11 : 0);
    const distance = 116 + i * 29 % 18;
    matrix.makeRotationY(a).scale(new T.Vector3(11, h, 11));
    matrix.setPosition(Math.sin(a) * distance, h / 2 - 3, Math.cos(a) * distance);
    towers.setMatrixAt(i, matrix);
    towers.setColorAt(i, new T.Color([0x67747b, 0x7f878c, 0x9c9086][i % 3]));
  }
  scene.add(towers);
  return sun;
}
