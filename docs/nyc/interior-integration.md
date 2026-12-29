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

NYC-037 时 `orchard20-5` 仅装配墙体、楼板和踏步，共 11,035 个室内部件。

## NYC-036 和 NYC-037 验证

- `npm.cmd run typecheck`
- `npm.cmd run test:unit`，288 项通过
- `npm.cmd test`，日常预览、WebGPU、WebGL2、桌面和移动视口通过
- `node scripts/check-sample.mjs`，20 栋样本切换、24 个街面导览点和原场景往返通过
- `node scripts/check-interior-entry.mjs`，20 栋从街面入楼、逐层上行、逐层下行和返回街面通过
- `node --test tests/interior-runtime.test.mjs`，20 栋档案、120 层入口和路径目标通过

## NYC-038 装修与陈设

装配全部 56,333 个室内部件。835 间各有墙色、主题墙、踢脚线、三联画、顶灯和独立的地板饰面与天花板。两面饰板厚 2 厘米，贴合原结构板，家具抬高、顶灯下移同样距离。四套风格分别使用木条、瓷砖、水磨石和拼花。陈设共 2,685 件，含货架、冷柜、收银台、沙发、电视柜及厨房电器等，模型占地只供排布，碰撞按分件处理。

按 `模板/楼号/层号/room/房号/分件` 编号，沿用原有墙体、梯板和踏步的编号与位置。完整挂画由 2 厘米彩色子盒生成贴图，不叠画单色外盒。每幅只占一个完整碰撞盒。

- `node scripts/interior/check.mjs`：混合、办公、住宅、商铺各 120 层，倒序重建、实体重叠、洞口、门和家具净空检查通过，均无弃用开间。
- `node scripts/interior/walk.mjs --all`：四组各上行和下行 100 段，混合组 3,753 个路线目标。独立角色从门内起步。
- `tests/interior-runtime.test.mjs` 核对每间饰面、灯位和挂画。`scripts/check-interior-entry.mjs` 对照正式蓝图与计划的有序编号，逐栋由街面进入，走到房门与家具正面，登顶后原路返回街面。
- 类型检查、289 项单测及 `npm.cmd test` 通过。Playwright 检查 127667 二层起居室：1280×720 WebGPU 与 390×844 WebGL2 各转向两次，截图抽样各有 299 至 382 种颜色，瞄准中幅和转向侧墙的命中编号一致。
