# 开发交接

[十厘米统一格距复测](milestones/V2.14.md#十厘米统一格距复测)已通过。运行 `node scripts/voxel/six.mjs --lab` 重跑七档并生成 `checks/drop.html`，追加 `--build-only` 可只生成页面。用 `node scripts/voxel/check-drop.mjs` 验证桌面和手机视口。整楼模拟在本机预计算，部分组合需重算一次。旧的 20 厘米结果不再作为验收基准。

[M5 金属梁弯折](milestones/V2.14.md#金属梁弯折)已完成中央支点试件。运行 `node scripts/voxel/six.mjs --lab --build-only`，打开 `checks/drop.html` 选“金属梁”，对照 1、10、50 米。用 `node scripts/voxel/check-drop.mjs` 复测调参和回放。弯折前后只有一个受导向的刚体，断后两段自由运动。

下一步建议回到 [M4 钢筋混凝土试件](milestones/V2.14.md#钢筋混凝土隔离实验)，验证剥落后未断钢筋能否连接两侧、弯折悬挂并停稳，断筋后再释放。当前钢筋仅记录连接状态，尚未进入六层楼正式资产和存档。

运行 `node scripts/voxel/six.mjs --lab` 后在 checks/drop.html 选砖墙。对照 5、10、20 米，分辨[裂缝、整砖和砖内破碎](milestones/V2.14.md#砖墙弱连接)。断面记录只保留在本次模拟，尚未接入存档或实楼砖墙。

**破坏开发约束：[D-12](modules/teardown-destruction.md#统一基础体素尺寸)。** 所有材料及实验统一使用 10 厘米基础格距。后续接入前检查薄玻璃、砖缝和钢筋的表现与碰撞近似，不能把材料特例当成网格尺寸配置。

[M3 材料近景](milestones/V2.14.md#材料近景)已验证。切换木板、砖墙、混凝土查看独立阈值。六层样楼未标砖材，砖墙只在试件验收。

[脱离与玻璃](milestones/V2.14.md#脱离与玻璃)的独立阈值限纯玻璃刚体，含窗框的复合件仍用结构规则。

[简化配筋](milestones/V2.14.md#简化配筋)默认开启。按角色和格坐标模拟跨裂缝连接，不含钢筋可视化、弯曲及累积疲劳。重跑七档实验后用钢筋连接开关对照最大块。

[局部连续断裂](milestones/V2.14.md#局部连续断裂)：运行 `node scripts/voxel/six.mjs --lab` 生成 checks/drop.html，互撞复裂默认开启。下一轮复核低高度反弹和小块凸包接触，尚未验证长期停稳或实时运行。

隔离分支[无预切缝落地对照](milestones/V2.14.md#无预切缝落地对照)已修正孤立窗并验证单体平落。下一轮可测偏心障碍物接触，分开测分量遍历和碰撞重建。独立实验不能抵扣正式验收。

**下一步：[V2.14 的 T0 规则隔离](milestones/V2.14.md#任务表)，待开始。** 按[体素破坏方案](modules/teardown-destruction.md#t0-规则隔离)先隔离六层样楼的实验路径，保留原承重路径作对照。验证实验路径不调用承重、预分块和整楼侧推，记录切削前后的分量与刚体变化。完成 T0 至 T6 并由用户确认坍塌录像后，再讨论是否接入承重计算。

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
- [室内实击](nyc/interior-integration.md#nyc-039-室内破坏与碰撞)：`node scripts/check-interior-strike.mjs` 及 `--webgl` 复测 127667；`tests/nyc-collapse.test.mjs` 另验断柱撤碰撞和整幅挂画落下后按 2 厘米彩格复击。

- [逐栋恢复](nyc/recovery/0fa7d6ad679c/README.md)：原候选参数 40/40，另验双楼归属、兼容与场景隔离。复算 `node scripts/nyc/recovery-report.mjs`。变更预览后须按新哈希取证，不沿用旧版结果。
- [物理专项](nyc/slide-recheck.md)：保留撞走底座后上层唤醒、无根件滑移和接地后恢复摩擦。509883 用 `node scripts/nyc/recovery.mjs --full 509883 --trace-source=o/109`，默认 1.6 米，不能换用 1.8 米补测。
- [性能对照](nyc/loads/README.md#独立复审)：`node scripts/nyc/load-report.mjs docs/nyc/loads/slide docs/nyc/loads/review`。两批均 9/9 达标，仍有长帧。硬件采样须独占机器。
- [保留限制](ISSUES.md)：I-05 卡顿风险；I-10 的 510185 默认实击、382407 旧复击和 455579 原 2 米瞄点仍失败。未测真机触屏、20 栋同时坍塌或跨区装卸。
