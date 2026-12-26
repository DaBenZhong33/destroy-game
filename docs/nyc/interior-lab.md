# 室内实验：对话 B

本页记录基于 V2.11 的独立预研，不是 [V2.14](../milestones/V2.14.md) 正式验收。不导入游戏主循环，不改场景、物理、输入、存档或共享预览。

## 独立查看

在仓库根目录执行 `node examples/interior/build.mjs`，直接打开生成的 `examples/interior/index.html`，无需服务器。切换楼号、层号和测试用途；户型视图将墙截低以显示室内。通路开关叠加蓝色几何路径及棕色入口、梯前和电梯井预留框。家具视图按单件列出尺寸、材料和净空。示例：[构建](../../examples/interior/build.mjs)、[查看器](../../examples/interior/viewer.mjs)。

重跑 `node examples/interior/check.mjs`（默认使用本机 Chrome）。离线 Chrome 158.0.8127.37 在 1280×720 和 390×844 验证 719052 二层、15298 首层六间商铺、1158170 顶层办公测试和家具单件切换。HTML 与 `examples/interior/checks/` 截图仅在本地生成，不入库。变更生成器后先重新构建。

## 原创家具

[目录与实例化](../../src/game/interior/furniture.ts)使用毫米设计、米制输出。14 款共 138 个带颜色和材料的轴对齐盒，包括床、沙发、桌椅、衣柜、厨卫电器与洁具、陈列架、收银台、电脑工位和文件柜。尺寸按日常使用尺度设计，不是对楼内物品的量测。

```js
import {catalog, instantiate} from './src/game/interior/furniture.ts'
const item = instantiate('desk', 'lab/b1/2/study/desk', 3, 3.78, 5, 1)
console.log(catalog.desk.name, item.bounds, item.access, item.parts)
```

传入目录键、实例编号、中心 x、落地 y、中心 z 和朝向（0 至 3 依次为 +z、+x、-z、-x）。目录局部原点在底面中心。实例 `parts` 的分件编号由实例编号和部件名组成；按项目 `Part` 的材质、中心和尺寸即可渲染并取分件碰撞盒，无承重角色。`bounds` 是摆放占地而非整件实心碰撞；正前方 `access` 净深 0.8 或 0.9 米，可共用但不可放实体。未验证运行时碰撞与破坏。

专项：`node --test tests/interior-furniture.test.mjs`。覆盖编号复现、各朝向外接盒、分件接触与重叠、实例隔离和非法输入。

## 逐层调用

从仓库根目录用支持原生 TypeScript 的 Node.js 运行。依赖同项目，缺失时先 `npm.cmd ci`。

```js
import {samples} from './scripts/interior/samples.mjs'
import {generateFloor} from './src/game/interior/plan.ts'
const b = samples().find(r => r.id === 'b719052-v1')
const floors = b.stories.map(s => generateFloor(b, s.level))
const office = generateFloor(b, 2, 'office')
console.log(office.inference, office.diagnostics, office.skipped, office.rooms)
```

[样本适配](../../scripts/interior/samples.mjs)只读 V2.11 的立面方案和实体投影 `structureRecord`，附加逐面 `shopEvidence`。压缩的结构清单不含实体坐标，故从同一套蓝图重算 20 栋 33,458 件。传入其他同型记录时该证据可省略。楼高和层数沿用源档，楼板、门窗和井位沿用游戏结构。[生成器](../../src/game/interior/plan.ts)不把店面候选当作室内实测。各层保留模板版本、依据、推断字段及低置信标记；未知商铺数仍为 null。默认首层商铺、楼上住宅。逐层显式传入 `home`、`shop` 或 `office` 可组合任意测试楼，不修改样本。

- [网格](../../src/game/interior/grid.ts)按板面覆盖面积构造 10 厘米格，保留凹口、缺板和井洞，外墙、柱梁及其他原件投影不参与分房。由门件反查内侧落点，门周扩 1.32 米、窗周扩 0.65 米排除新实体。楼梯和电梯井读取楼板洞口，首层向上看一层。按首层稳定门号确定整栋双跑梯的折返朝向，踏步与平台归下层，最高层不再向上生成。
- [开间与陈设](../../src/game/interior/layout.ts)沿楼梯长轴留 1.44 米中央通道，两侧按可用深度动态分段，宽楼可在梯侧加开间。按面积依次选功能，试放 0.1 米隔墙、1.1 米门洞、2.1 米以上过梁和四向家具。每次试放检查同层门、梯前、室内门及家具正面到同一根点的连通性。主件不能落位则更换门位或舍弃开间，次要家具按净空选配。没有厨房或卫浴的紧凑层不代表完整住宅户型。
- 返回 `rooms`、`items`、`reserved`、`parts` 和同层折线路径 `routes`。分件由模板、楼号、层号、房间及部件名编号，不含原结构。不存在的层或无效用途抛出异常；层高、洞口、入口或布局不可行时 `diagnostics` 带楼层与原因，不能装配该层。部分候选未采用时 `skipped` 记录边界及原因。

## 批量验证

`node scripts/interior/check.mjs` 输出默认逐层「层号/用途/房间/陈设/未采用开间」，再打印四组总数。每组对相同的 20 栋、120 层重排结构件与楼层顺序重建，逐字段相等；33 个入口、100 段跨层楼梯均检查。四组为同一批样本的不同测试，不能相加当作实楼数量。

| 方案 | 房间 | 陈设 | 新增分件 | 路径目标（含根点） | 未采用开间 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 默认混合 | 820 | 2124 | 28048 | 3177 | 0 |
| 办公测试 | 820 | 2865 | 33051 | 3918 | 0 |
| 住宅测试 | 820 | 2121 | 25034 | 3174 | 0 |
| 商铺测试 | 820 | 2135 | 44030 | 3188 | 0 |

15298、509883、510185 三栋梯前两侧柱外净宽均不足 0.8 米。在原洞口内将梯段净宽调为 0.86 米，双跑区域长 3.2 米。二层起在原预留范围内补两块 L 形组合钢平台，首层沿用地坪。通路允许穿过净高足够的梁下，不穿柱。按旧版 `a1a8fe5` 冻结的 72 个候选范围逐层核实房间、陈设及连通，缺板反例可检出。未改承重件。

[独立验算](../../scripts/interior/audit.mjs)按原盒边缘分段扫过板面及每段 0.64 米宽、1.8 米高的通路，查部件穿插、编号、家具正面净空、门梯预留、首末踏步接边和步高（不超过 0.19 米）。[生成回归](../../tests/interior-plan.test.mjs)与[反例](../../tests/interior-audit.test.mjs)含断板、受阻、错层、缺门及编号重复。重跑 `node --test tests/interior-*.test.mjs`。

门到落点假设门扇已打开。楼梯检查不模拟上楼动作、头顶扫掠或扶手碰撞；电梯井只留空。无完整装修、实机步行、破坏、失托、卸载、持久化或性能结论。NYC-035 后须核对新结构版本、门和步行控制器、非承重件归属、按需加载和存档布局，再按 NYC-036 至 042 正式验证。
