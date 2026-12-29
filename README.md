# 纽约街角：破坏沙盒

开发接续：[项目目标](docs/PROJECT.md) · [当前进度](docs/PROGRESS.md) · [下一步](docs/HANDOFF.md) · [系统索引](docs/ARCHITECTURE.md) · [路线图](docs/ROADMAP.md)

用 Chrome 或 Edge 直接打开 [纽约街角-预览.html](纽约街角-预览.html) 即可离线游玩，无需服务器。源码位于 `src/game/`，使用 TypeScript、Three.js 和 Rapier，优先使用 WebGPU，兼容 WebGL 2。

项目文档：[破坏测试计划与验收矩阵](TESTING.md)。

## 离线试玩

**实楼样本**　按 P 或点暂停，选择「探索 20 栋实楼」，也可在预览地址末尾加 `#sample`。左上角「实楼导览」能跳到 24 个临街面并查阅署名。虚线色块表示没有可用的照片色，其他色块也可能受阴影影响。观察来自 2006 至 2023 年的[历史影像](docs/nyc/coverage.md)，门窗位置、店名和缺失特征有模板补全。沿街可走至距路口约 56 米，[整栋结构](docs/nyc/structure.md)可切削，包含背墙、楼板和屋顶。打断局部支撑后，失托墙段会落下。剩余墙柱不足以承重或平衡重心时才会整楼失稳；落块能撞伤邻楼，停稳后可以继续拆。见[室内装配前逐栋实击](docs/nyc/collapse/README.md)。选择「返回原街角」可回到 120 号样板。**切换前请手动备份**，各场景分别保存。

**[实楼室内](docs/nyc/interior-integration.md)**　临街橱窗能看到真实货架、冷柜和收银台，从侧开的门进入开放卖场，沿楼梯抵达楼上住宅。住宅及后勤房间有实体门框和敞开的木门；目前门扇固定开启。隔墙、地板饰面、挂画、灯具、货架和家具均可拆，失托残骸可以继续受击。用途和布局是游戏推断，室内存档恢复及带室内整楼坍塌仍待验收。[店面修复记录](docs/nyc/storefront-entry.md)。

四段街道采用 [B 级老式商业街模板](docs/nyc/streetscape.md)。在地址末尾加 `#sample&custom` 可单独试拆定制演示的朱红灯杆与蓝邮箱。它们只是配置样例，无实景还原结论。

**[20 栋公寓试装](docs/nyc/interior-integration.md#20-栋一梯两户试装)**　运行 `node examples/interior/walkup-build.mjs` 后打开 `examples/interior/walkup.html`，选楼选层即可进入游戏。也可在预览地址末尾加 `#sample&walkup=2` 从 127667 二层楼梯口开始，或用 `#sample&walkup=16&building=b1158170-v1` 进入 1158170 顶层。首层商铺，楼上一梯两户，试装独立存档，不影响普通实楼入口。

### 模型工坊

按 P 或点暂停，进入「模型工坊」。选择本地 GLB、OBJ、STL、预制体素 JSON 或「红砖水塔示例」。选好尺寸和材料后点「开始试拆」。可以直接导入 [门架体素](examples/portal.voxel.json)，打断两根砖柱，木梁会落下，灰色基座不会损坏。切回街区后，通过工坊「继续试拆」恢复。工坊仅保留最近一个模型和对应的进度，新建模型需确认替换，不覆盖街区存档。工坊的进度文件只适用于同一份已安装的模型，不含源模型。

导入仅在本机进行，使用浏览器 IndexedDB。以 Y 轴向上，最长边 1 至 6 米，体素边长 10、15 或 20 厘米。默认只生成外壳；实心填充会填满所有封闭空腔，包括密闭房间。开放网格不能保证填充。地基表示固定支撑，保护表示不能切削，可分别设置。取消所有锚定会使整个模型成为可移动刚体。

目前支持静态三角网格，源文件最大 16 MiB、12 万三角面、2048 个节点，合并后最多 4500 个盒。优先使用未压缩、无外链的 GLB，保留静态变换和材质底色，不还原贴图、骨骼或动画；OBJ 不加载外部 MTL。超限时可简化网格或增大格距。

### 制作可复用模型

使用 Node.js 24 在项目目录运行以下命令。输出文件必须不存在，最后的配置文件可省略。将输出的 JSON 放进工坊即可试拆。

```powershell
node scripts/bake-model.mjs examples/portal.obj checks/portal.json examples/portal.recipe.json
```

[门架配置](examples/portal.recipe.json)按名称和局部坐标指定规则。优先级从低到高：自动推断、`byMaterial`、`byMesh`、`regions` 顺序覆盖；`foundation: true` 额外固定最底层。区域 `min` 包含、`max` 不包含，以模型包围盒最小点为零点，按 X、Y、Z 整格编号，只覆盖有材料的格子。颜色是十进制 RGB。六种材料的切削参数与密度见 [materials.ts](src/game/engine/materials.ts)。

程序生成的模型可用 [bake](src/game/engine/recipe.ts) 将 Three.js 对象和配置转为可序列化的 `VoxelAsset`，再用 [instantiate](src/game/engine/instance.ts) 按底面中心摆放。每次放置使用不同的实例编号，同一实例内按实心面接触传递支撑，棱角接触不承重。接入世界的示例见 [scenes.ts](src/game/world/scenes.ts)。工坊是独立试拆场，纽约街区现有建筑仍使用原分区承重规则。

### 原街角与通用操作

可沿 Orchard Street 和 Rivington Street 各向步行约 42 米。WASD 移动、Shift 跑步、空格跳跃、方向键或拖动转向。未锁定时首次左键只锁定鼠标，不攻击；锁定失败时可拖看并用 F 使用工具。P 或右上角按钮暂停并可返回街口。触屏用左下摇杆和画面拖动。熟食店和洗衣房分别从临街入口进入；从 120 号门厅直上二楼，平台两侧为 2A 和 2B。

用 1、2、3 或工具栏选择拆解锤、共振器、夹爪，左键、F 或触屏手掌键使用。玻璃、木材、金属等都逐格掉块。相同一击下，织物、玻璃和木材的缺口较大，混凝土和金属的缺口较小。站在侧招面向 Orchard Street 的一侧仰视，夹爪短按让侧招原位掉落，长按搬动，松开后还可再抓。暂停菜单支持本地手动备份、文件导入导出和恢复重建前进度。R 重建，返回街口不重建。

触屏摇杆推到外圈冲刺，金色表示正在冲刺。路缘与普通台阶自动通过；靠近 0.81 至 1.2 米高的稳固平台，向前并按跳跃可登上平台。顶部过窄、上方受阻或落点不稳时不会翻越。

拆解锤射程 3 米，锁定后左键逐层凿开一片，右键或触屏准星按钮精凿一格，按住可连锤。墙面每格约 10 厘米，沿厚度每层约 5 厘米。精凿按落锤时的实际位置命中，打通后才能直接打到后方。共振器射程 8 米，以第一个落点为中心扩散，可以波及近处墙后的材料。夹爪射程 6 米，可搬动跨度不超过 2.85 米的残块，不能隔墙抓取。R 可中断坍塌并重建。

可沿街拆车身和车窗、截断树干与灯杆、打穿周边店招、橱窗及低层外墙。街具、车辆和树木从初始画面起就采用与切削、碰撞一致的方块造型。周边建筑不含完整室内，远景和高层不可拆。

地面最难破坏，比金属更耐凿。马路、人行道、路缘、首层地坪和门槛每层约 2.5 厘米，共振首击只留浅坑，对准坑底连续击打才能挖穿。斑马线和井盖随路面缺损，马路下 30 厘米的基底不可拆。楼上楼板和楼梯不变。

原街角、实楼样本与工坊均不自动保存。刷新、关闭或切换场景前，按 P 选择「手动备份」。重新打开时读取上次已保存的进度，细小临时碎屑不存档。跨浏览器、换路径或关闭隐私窗口前请先导出文件。

实楼街景使用新布局 `orchard20-7`，定制演示为 `orchard20-7-demo`，住宅试装为 `orchard20-7-walkup2`，存档互不通用。旧布局 `orchard20-1` 至 `orchard20-6` 及对应定制、试装的备份保留在原库，只能用对应的旧预览读取。原街角和工坊不受影响。

20 栋实楼的首层橱窗与楼上窗户均为可破坏的真实透明玻璃。普通模板已补近窗隔墙采光洞，可透窗看见实际房间；284703 上层的临窗前翼仍为空置空间。详见[上层窗修复](docs/nyc/upper-windows.md)。

## 本地开发

开发环境使用 Node.js 24，首次安装依赖运行 `npm.cmd ci`。

- `npm.cmd run build`（或 `npm.cmd run build:preview`）：先严格类型检查，再构建单文件 `纽约街角-预览.html`。
- `npm.cmd run test:unit`：使用 Node.js 测试模拟与数据逻辑。
- `npm.cmd run test:preview`：构建、单测和 Chrome 离线桌面与竖屏双后端基础操作。要求硬件 WebGPU，截图在 `checks/preview-*/`。地址加 `#webgl` 可强制兼容后端。
- `npm.cmd test`：日常回归。在基础操作之外逐件检查街区材料，再测灯牌、店招文字、雨棚、实楼室内通行与破坏，均使用刚构建的预览。
- `npm.cmd run test:release`：发布前回归，覆盖日常测试和所有已登记的专项脚本。范围和验收条件见[破坏测试计划](TESTING.md)。
- `npm.cmd run benchmark`：重新构建并运行性能测试。快速检查用 `npm.cmd run benchmark -- --smoke`。

## 专项测试与数据

- `node scripts/check-sample.mjs` 在离线预览核对两种屏幕上的原街角往返、真实楼号、楼高与全部 24 处导览。加 `--webgl` 复测兼容后端。数据制作与复算见[档案说明](docs/nyc/archive.md)。
- `node scripts/nyc/collapse.mjs`：从离线预览逐栋实击，默认输出到 `checks/collapse/`；可附楼号数字单独重测。证据更新和校验见[V2.12](docs/milestones/V2.12.md#逐栋取证)。
- `node scripts/nyc/recovery.mjs`：逐栋备份、关闭浏览器重开并续拆；加 `--multi` 验证双楼归属。合入版证据见[逐栋恢复](docs/nyc/recovery/0fa7d6ad679c/README.md)。
- `node scripts/nyc/load-bench.mjs --out repeat`：独占机器测单楼、双楼连续及重叠坍塌各三轮。构建、采样与复算见[物理负载协议](docs/nyc/loads/README.md#复测)。

- `node scripts/check-workshop.mjs`：构建预览后，桌面和触屏测试 OBJ 导入、修改材质、切削、切换存档、水塔试拆、重建及预制 JSON 导入。

- `node scripts/check-street.mjs`：构建预览后检查右键单格精凿、读档续凿、车窗和橱窗局部破坏、路坑通行、断树掉落及街区重建，截图在 `checks/street/`。

- `node scripts/bench-fracture.mjs`：比较预切和两种体素尺寸的切口精度与开销。
- `node scripts/check-collapse.mjs`、`node scripts/check-chips.mjs`：离线测原街角的整楼坍塌与近景，`--webgl` 强制兼容后端；加 `--record` 用本地 FFmpeg 录制带声音的 MP4 到 `checks/collapse/`。不录像时整楼测试还会验证中途重建。
- `node scripts/check-rubble.mjs`：局部坍塌、堆叠、完全关闭重开、搬运、再拆及重建。
- `node scripts/check-windows.mjs`：桌面和竖屏逐格凿开玻璃、击断横框，核对缺口和重开，另测消防梯与雨棚。支持 `--webgl` 和 `--record`，录像在 `checks/windows/`。
- `node scripts/import-city.mjs`：仅更新地理快照时联网执行，常规构建直接读已提交的离线数据。
- `node scripts/compare-physics.mjs`：在临时离线包对比 cannon-es 和 Rapier 的高速撞击、约束和堆积表现。
- `node scripts/check-continuation.mjs`：在独立临时用户目录完整重开 Chrome，验证侧招落点、损伤、备份、坏档拒绝、文件往返和十次重建恢复。
- `node scripts/check-fallback.mjs`：模拟无 WebGPU、无适配器和双后端不可用，检查自动回退、低画质画面与失败提示。
- `node scripts/bench-preview.mjs`：本机 Chrome 硬件 WebGPU 低画质 1280×720，探索、周期重建连续破坏、不重建持续拆除各 60 秒、三轮。每轮均需达到 30 FPS，P99 不超过 66.7 毫秒、最长帧不超过 500 毫秒。报告写入 `checks/benchmark-*.json`。`--single`、`--smoke` 和 `--webgl` 仅供诊断。预览地址加 `#low` 可关闭抗锯齿和阴影并限制内部像素比。
- `npm.cmd run benchmark -- --sample` 单独构建并测量 20 栋实楼。报告按布局区分，记录预览校验值及实楼受损面。默认基准仍运行原街角。
- `node scripts/check-depth.mjs`：构建预览后检查两种后端的桌面和竖屏首次凿入、重开续凿、贯穿命中，截图在 `checks/depth/`。普通锤击逐层挖深，共振仍可直接贯穿样板墙。
- `node scripts/check-strokes.mjs`：鼠标和触屏连击、停手、取消与空挥；`--webgl` 切换后端，`--record` 在 `checks/strokes/` 录制桌面操作。另用 `node scripts/bench-voxels.mjs` 与本地 Git 的 `edc5d2d` 对照散块 CPU 耗时。
