# 开发交接

**[U1 修复后自动复验通过](nyc/u1.md#修复后自动复验)，本次止于 U1。** 已补六楼手动备份、重开续凿、坏档拒绝、雨棚搭接与盒外断面回归。运行 `node scripts/voxel/u1.mjs` 后对比 `checks/u1.json` 和 `docs/nyc/u1.json`；新留档以真实窗件为准，补测见 `recheck`。

- [U2 全场景材质检查与实验规则接入](nyc/u2-materials.md)已完成。六个正式场景均无未识别材质，材质规则层和木材/砖墙残骸碰撞分派已接入，玻璃接触碎片、混合件、配筋混凝土、金属梁和读档续拆已复测。下一步进入 P1，需用 U2 接入后的正式试玩建立材质分项性能基线。
- U2 通过后才开始 [P1 物理求解优化](milestones/V2.14.md#性能专项验收)。用接入后的正式试玩建立各材质与混合材质基线，分项测量碰撞与求解、材质损伤判定、连通分组、碰撞体重建和轨迹记录。旧实验的 8.73 秒仅作历史对照。
- 独立回归：运行 `node scripts/voxel/six.mjs --lab --measure` 复测七档落差和对照组。去掉 `--measure` 生成 `checks/drop.html`，只生成默认组可用 `--lab --build-only`。用 `node scripts/voxel/check-drop.mjs` 检查双视口。默认页读取内置回放，测求解时间需直接调用 `drop`。
- [D-12](modules/teardown-destruction.md#统一基础体素尺寸) 固定 10 厘米格距，正式场景及隔离实验均已复验通过。保留简化配筋、材料试件和金属梁弯折。M6 钢筋悬挂已撤回。20 厘米实验数据仅作历史记录。
- P2 排查低落差反弹、偏心碰撞、穿地及重算。P3 验证物理与渲染并行，再进入 [T0 规则隔离](modules/teardown-destruction.md#t0-规则隔离)。保留原承重路径作对照，完成 T6 并由用户确认坍塌录像后再讨论是否接入承重计算。

**追加：[带室内坍塌专项](nyc/frame-settle.md)。** 运行 `node scripts/nyc/frame-settle.mjs` 检查 20 栋或追加楼号。统一撤柱全部通过；街景按 I-13 排查两块近地件的向下接触、睡眠与唤醒，不强制锁死。旧步行实击路线仍需按当前布局复核。未验收带室内存档和多楼负载。

**当前：[上层真实窗与住宅采光](nyc/upper-windows.md)。** 默认 `orchard20-7`、定制 `orchard20-7-demo`、试装 `orchard20-7-walkup2`，模板 `orchard-interior-lab-6`。721 片上层窗不再使用不透明底板或假窗图；普通模板近窗平行墙开实体采光洞，保留窗下墙、过梁、端柱与房门。旧库保留且拒绝导入。类型检查、317 项单测、四组几何与步行、双后端上层窗实击通过，完整日常回归通过。

默认装配 20 栋、120 层、833 个房间或开放区域、58,265 个室内部件。33 个实体侧开入口分别连通营业区，125 片橱窗展示真实卖场。上层近墙整窗遮挡为 0；19 栋 96 个上层可透窗看见家具，284703 四层临窗前翼仍为空置，见 [I-12](ISSUES.md)。保留 [V2.13](milestones/V2.13.md) 的 `b0d8144` 作为室内装配前对照。

[20 栋一梯两户试装](nyc/interior-integration.md#20-栋一梯两户试装)：`#sample&walkup=2` 默认 127667，追加 `&building=b509883-v1` 可查看狭颈楼。独立布局有 20 栋 120 层、200 户、69,385 个室内部件。本轮未重排户型，100 个住宅层均可透窗看到真实家具。

试装剖面图：运行 `node examples/interior/walkup-build.mjs`，打开 `examples/interior/walkup.html`，左上角切换楼号，选层后点「进入楼层」。修改户型后同时更新根目录的离线预览，运行 `node examples/interior/walkup-check.mjs`。已通过桌面和手机视口的 20 栋切换及指定楼层跳转、普通样本日常回归。

**T6 完成后继续 [NYC-040 按需加载与性能](milestones/V2.14.md)。** 目前一次性装配。卸载时保留连接状态、缺失编号和余料，按楼号处理外部击穿及整楼脱离。NYC-041、042 仍须覆盖已卸载房间的恢复、逐栋通行与多楼负载。

- [室内专项](nyc/interior-lab.md#批量验证)：`node scripts/interior/check.mjs` 复核四组布局，`node scripts/interior/walk.mjs --all` 复跑四组步行。独立角色从门内起步，不替代正式角色从街面入楼。
- [正式室内集成](nyc/interior-integration.md)：`node --test tests/interior-runtime.test.mjs` 核对档案和路径，`node scripts/check-interior-entry.mjs` 逐个街门进入营业区，再逐栋上下楼返回。`node scripts/check-storefront.mjs` 及 `--webgl` 核对透窗内景、玻璃实击和门扇碰撞。
- [上层窗专项](nyc/upper-windows.md)：`node scripts/check-upper-windows.mjs` 及 `--webgl` 核对普通二层、玻璃立面二层与十四层的双向透视、窗内实击、窗后家具命中、余料及重建；已列入日常回归。窗外高位仅作检查机位，不证明角色可悬空通行。
- 本轮附加 `node scripts/check-sample-damage.mjs` 与 `node examples/interior/walkup-check.mjs` 均通过。前者完整保留外墙读档续拆和场景隔离断言，透明宽窗机位横移以包含真实破口边缘，未放宽画面阈值；后者确认桌面、移动指定楼层进入布局 7。
- [独立查看器](nyc/interior-lab.md#独立查看)与[漫游](nyc/interior-lab.md#第一人称漫游)：分别运行 `node examples/interior/build.mjs`、`node examples/interior/walk-build.mjs`，生成物不入库。
- [室内实击](nyc/interior-integration.md#nyc-039-室内破坏与碰撞)：`node scripts/check-interior-strike.mjs` 及 `--webgl` 复测 127667；`tests/nyc-collapse.test.mjs` 另验断柱撤碰撞和整幅挂画落下后按 10 厘米格复击。

- [逐栋恢复](nyc/recovery/0fa7d6ad679c/README.md)：原候选参数 40/40，另验双楼归属、兼容与场景隔离。复算 `node scripts/nyc/recovery-report.mjs`。变更预览后须按新哈希取证，不沿用旧版结果。
- [物理专项](nyc/slide-recheck.md)：保留撞走底座后上层唤醒、无根件滑移和接地后恢复摩擦。509883 用 `node scripts/nyc/recovery.mjs --full 509883 --trace-source=o/109`，默认 1.6 米，不能换用 1.8 米补测。
- [性能对照](nyc/loads/README.md#独立复审)：`node scripts/nyc/load-report.mjs docs/nyc/loads/slide docs/nyc/loads/review`。两批均 9/9 达标，仍有长帧。硬件采样须独占机器。
- [保留限制](ISSUES.md)：I-05 卡顿风险；I-10 的 510185 默认实击、382407 旧复击和 455579 原 2 米瞄点仍失败。未测真机触屏、20 栋同时坍塌或跨区装卸。
