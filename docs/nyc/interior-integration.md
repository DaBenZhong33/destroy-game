# V2.14 正式室内集成

## NYC-036 用途与模板

正式样本沿用 `orchard-interior-lab-4`。`src/game/interior/assembly.ts` 从 20 栋实楼的立面结构部件和 `SamplePlan` 建立室内档案，再调用 `generateFloor` 生成 120 层计划。

- 首层默认使用商铺模板，楼上默认使用住宅模板。
- 商铺候选、来源方法和未知值写入 `inference.shopEvidence`。
- 每层保留 `use`、`template`、`style`、`inference`、`diagnostics` 和 `skipped`。
- 推断用途的置信度保持 `low`，没有把模板值写回建筑原始档案。
- 20 栋、120 层、835 个房间和 33 个首层入口的编号可重建。

## NYC-037 房间与通行

`generateFloor` 使用既有入口、门窗、楼板和洞口生成房间分隔、走廊预留、楼梯、适用的电梯井以及路径目标。每层保存 `entryRoutes`、`routeTargets` 和对应的 `routes`。入口路线包含街外点和门内落脚点，楼梯路线使用生成的踏步几何。

正式 `orchard20-5` 样本当前只装配墙体、楼板和踏步，共 11,035 个室内部件。完整家具、灯具和挂画计划仍保留在楼层数据中，留给 `NYC-038` 接入。

## 验证

- `npm.cmd run typecheck`
- `npm.cmd run test:unit`，288 项通过
- `npm.cmd test`，日常预览、WebGPU、WebGL2、桌面和移动视口通过
- `node scripts/check-sample.mjs`，20 栋样本切换、24 个街面导览点和原场景往返通过
- `node scripts/check-interior-entry.mjs`，20 栋从街面入楼、逐层上行、逐层下行和返回街面通过
- `node --test tests/interior-runtime.test.mjs`，20 栋档案、120 层入口和路径目标通过

## 边界

室内破坏、按需加载、存档恢复和带室内的整楼坍塌尚未验收。正式样本暂不装配家具和装修分件，避免把 `NYC-038` 的功能提前混入本阶段。
