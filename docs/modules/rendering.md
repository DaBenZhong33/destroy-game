# SYS-03 渲染与 SYS-12 性能

[初始化](../../src/game/rendering/renderer.ts)优先 WebGPU，兼容 WebGL 2。[投影同步](../../src/game/rendering/changes.ts)连接世界变化和场景，[碎屑](../../src/game/effects/voxels.ts)是临时效果。启动参数 `#webgl` 强制兼容后端，`#low` 使用低画质。

验证桌面与竖屏、初始与破坏后画面、背面遮挡和重建。入口：[预览](../../scripts/check-preview.mjs)、[后端回退](../../scripts/check-fallback.mjs)。性能用 `npm.cmd run benchmark`，按[验收矩阵](../../TESTING.md)逐轮判断，短测不替代全测。浏览器堆峰不等于显存或进程总占用。
