# 纽约街角：破坏沙盒

用 Chrome 或 Edge 直接打开 [纽约街角-预览.html](纽约街角-预览.html) 即可离线游玩，无需服务器。源码位于 `src/game/`，使用 TypeScript、Three.js 和 Rapier，优先使用 WebGPU，兼容 WebGL 2。

项目文档：[当前进度](docs/当前进度.md)、[产品需求文档](docs/需求文档.md)、[开发计划](docs/新一代开发计划.md)、[破坏系统](docs/破坏系统.md)、[验证记录](docs/验证记录.md)。

## 离线试玩

可沿 Orchard Street 和 Rivington Street 各向步行约 42 米。WASD 移动、Shift 跑步、空格跳跃、方向键或拖动转向，单击锁定鼠标；P 或右上角按钮暂停并可返回街口。触屏用左下摇杆和画面拖动。熟食店和洗衣房分别从临街入口进入；从 120 号门厅直上二楼，平台两侧为 2A 和 2B。见[公寓布局](docs/公寓布局.md)。

用 1、2、3 或工具栏选择拆解锤、共振器、夹爪，左键、F 或触屏手掌键使用。锤击两次可打掉熟食店的一块玻璃。站在侧招面向 Orchard Street 的一侧仰视，夹爪短按让侧招原位掉落，长按搬动，松开后还可再抓。暂停菜单支持本地手动备份、文件导入导出和恢复重建前进度。R 重建，返回街口不重建。

用锤子敲墙、楼梯可逐层凿穿，按住连锤。用共振器打掉门厅两侧纵墙、过梁和楼板交接处，观察失去支撑的楼板带动上层下落。剩余支撑够用就会停住。打碎上下玻璃和中横框后，窗台两侧会留下玻璃碎片和金属断段；试试打掉货架隔板或收银台。夹爪可搬动跨度不超过 2.85 米的残块；落地后仍能再拆。R 可中断坍塌并重建。道路、车辆暂不可拆。

物体停稳后自动保存缺口、连接、残骸及玩家位置至独立 IndexedDB 数据库 `nyc-orchard-v2`。不读取或覆盖旧版存档。运动中重建时仅恢复最近的稳定备份，细小临时碎屑不存档。跨浏览器、换路径或关闭隐私窗口前请先导出文件。

## 本地开发

开发环境使用 Node.js 24，首次安装依赖运行 `npm.cmd ci`。

- `npm.cmd run build`（或 `npm.cmd run build:preview`）：先严格类型检查，再构建单文件 `纽约街角-预览.html`。
- `npm.cmd run test:unit`：使用 Node.js 测试模拟与数据逻辑。
- `npm.cmd test`（或 `npm.cmd run test:preview`）：构建、单测和 Chrome 离线桌面与竖屏双后端回归。要求硬件 WebGPU，截图在 `checks/preview-*/`。地址加 `#webgl` 可强制兼容后端。
- `npm.cmd run benchmark`：重新构建并运行性能测试。快速检查用 `npm.cmd run benchmark -- --smoke`。

## 专项测试与数据

- `node scripts/bench-fracture.mjs`：比较预切和两种体素尺寸的切口精度与开销。
- `node scripts/check-collapse.mjs`、`node scripts/check-chips.mjs`：离线测整楼与近景，`--webgl` 强制兼容后端；加 `--record` 用本地 FFmpeg 录制带声音的 MP4 到 `checks/collapse/`。不录像时整楼测试还会验证中途重建。
- `node scripts/check-rubble.mjs`：局部坍塌、堆叠、完全关闭重开、搬运、再拆及重建。
- `node scripts/check-windows.mjs`：桌面和竖屏敲裂玻璃、击断横框，核对实体残片落点和重开，另测消防梯与雨棚。支持 `--webgl` 和 `--record`，录像在 `checks/windows/`。
- `node scripts/import-city.mjs`：仅更新地理快照时联网执行。数据、坐标与来源见[街区数据](docs/街区数据.md)，常规构建直接读已提交的离线数据。
- `node scripts/compare-physics.mjs`：在临时离线包对比 cannon-es 和 Rapier 的高速撞击、约束和堆积表现，见[物理选型](docs/物理选型.md)。
- `node scripts/check-continuation.mjs`：在独立临时用户目录完整重开 Chrome，验证侧招落点、损伤、备份、坏档拒绝、文件往返和十次重建恢复。
- `node scripts/check-fallback.mjs`：模拟无 WebGPU、无适配器和双后端不可用，检查自动回退、低画质画面与失败提示。
- `node scripts/bench-preview.mjs`：低画质 720p 探索和连续破坏，各 60 秒、三轮。`--single` 只跑一轮；`--smoke` 仅跑 5 秒一轮；`--webgl` 强制兼容后端。预览地址加 `#low` 可关闭抗锯齿和阴影并限制内部像素比。
- `node scripts/check-depth.mjs`：构建预览后检查两种后端的桌面和竖屏首次凿入、重开续凿、贯穿命中，截图在 `checks/depth/`。普通锤击逐层挖深，共振仍可直接贯穿。
- `node scripts/check-strokes.mjs`：鼠标和触屏连击、停手、取消与空挥；`--webgl` 切换后端，`--record` 在 `checks/strokes/` 录制桌面操作。另用 `node scripts/bench-voxels.mjs` 与本地 Git 的 `edc5d2d` 对照散块 CPU 耗时。
