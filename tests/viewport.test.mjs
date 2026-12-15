import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewport } from '../src/game/core/viewport.ts';

test('竖屏拓宽纵向视角，超高分辨率限制内部像素预算', () => {
  assert.deepEqual(viewport(1280, 720, 1), {aspect: 16 / 9, fov: 66, scale: 1});
  const portrait = viewport(390, 844, 3);
  assert.ok(portrait.fov > 80 && portrait.fov <= 88);
  assert.equal(portrait.scale, 1.5);
  assert.equal(viewport(3840, 2160, 2).scale, .5);
  assert.ok(Number.isFinite(viewport(0, 0, 1).aspect));
});
