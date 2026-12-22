import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, Raycaster, Scene, Texture, Vector3 } from 'three/webgpu';
import { Blocks } from '../src/game/assets/facadeGeometry.ts';
import { frontage, StreetFront } from '../src/game/world/frontage.ts';
import { cast } from '../src/game/destruction/damage.ts';
import { carve } from '../src/game/destruction/fracture.ts';

function shop() {
  const scene = new Scene(), local = frontage(), fixed = new Blocks();
  const f = new StreetFront(fixed, 8, -7.5, 12, -7.5, 'test', local, 16);
  f.panel(2, 1.5, .037, 2, 2, 10);
  f.masonry(fixed, 16, new Color(0xbf6142));
  const {fronts, syncFronts} = local.finish(scene, new Texture(), new Texture());
  const missing = new Set(), remnants = new Map();
  const sync = () => {
    syncFronts({missing, remnants});
    scene.updateMatrixWorld();
  };
  sync();
  const dir = new Vector3(0, 0, -1);
  const origin = x => new Vector3(x, 1.5, -6);
  // GPU 实例矩阵为单精度，取公共边界内侧的像素；游戏射线仍精确瞄准公共边。
  const render = x => new Raycaster(origin(x).setY(1.50001), dir, 0, 3).intersectObjects(scene.children)[0];
  const hit = x => cast(fronts.flatMap(p => remnants.get(p.id) ?? [p]), missing, origin(x), dir, 3);
  return { missing, remnants, sync, render, hit };
}

test('橱窗敲出局部真洞，射线穿过，贴图边缘不拉伸，重建恢复原貌', () => {
  const {missing, remnants, sync, render, hit} = shop();
  const {part, point} = hit(10);
  assert.equal(part.material, 'glass');
  assert.equal(render(10).object.name, '门窗与店招');
  const uv = render(10.68).uv;
  remnants.set(part.id, carve(part, [{...point, radius:.34}]));
  sync();
  assert.equal(hit(10), undefined);
  assert.equal(render(10), undefined);
  assert.ok(render(10.68).uv.distanceTo(uv) < 1e-6);
  missing.add(part.id);
  sync();
  assert.equal(render(10.68), undefined);
  remnants.clear();
  missing.clear();
  sync();
  assert.equal(hit(10).part, part);
  assert.ok(render(10.68).uv.distanceTo(uv) < 1e-6);
});

test('周边砖墙表皮受损后露出芯材，继续凿穿不会留下整面装饰网格', () => {
  const {remnants, sync, render, hit} = shop();
  const {part, point, distance} = hit(8.5);
  assert.equal(part.material, 'brick');
  const cut = {...point, axis:'z', radius:.32, depth:.09};
  remnants.set(part.id, carve(part, [cut]));
  sync();
  assert.ok(hit(8.5).distance > distance+.03);
  assert.ok(Math.abs(render(8.5).distance - hit(8.5).distance) < 1e-5);
  remnants.set(part.id, carve(part, [cut, {...point, radius:.32}]));
  sync();
  assert.equal(hit(8.5), undefined);
  assert.equal(render(8.5), undefined);
});
