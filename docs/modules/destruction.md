# SYS-01 破坏与体素

[目标选择](../../src/game/gameplay/target.ts)解析遮挡和首个落点，[破坏调度](../../src/game/destruction/collapse.ts)协调[切削](../../src/game/destruction/fracture.ts)、承重与残骸。显示碎屑不等于可继续命中的物理实体。

- [街区承重](../../src/game/destruction/structure.ts)分区与 120 号基础、楼层绑定。街具、临街面和路面另有[编号与装配约定](../../src/game/destruction/assemblies.ts)，改前缀会影响分类。
- [实楼结构](../nyc/structure.md)仅由本栋触底基础起算，按剩余实体盒追踪，结果见 WorldState.buildingLoads。10.5 米锚点只用于旧式周边立面，20 栋不使用。失效盒按连通组转入动态解算，保留同号仍有支撑的余料。
- [实楼失稳](../../src/game/destruction/buckling.ts)是游戏推断：临街两面分别在首层 0.6 至 2.4 米每 0.1 米比较触底墙墩余截面与蓝图。任一截面损失达到 65% 视作侧向约束破坏，地坪和基础之外分离墙面、板层与梁柱。初始侧移与自旋取失去的支承中心相对上部体积中心的水平偏心方向，幅值按损失比例折算；屋顶已全无触底路径时仅释放失托盒，不加侧移和自旋。底层侧背墙长段上下分裂，受压反力指向楼内，弯折速度随断面损失缩放；其后轨迹由 Rapier 求解。
- 地面按 `groundPart` 识别道路、人行道、路缘和 120 号基础，不提高普通混凝土硬度。地面切削硬度 7，高于金属的 6；普通锤半径 7.5 厘米，普通锤和精凿从上方逐层凿入约 2.5 厘米。共振半径 65 厘米，进深参数 8.5 厘米，实际缺口随格点和边缘扰动变化。紧邻物体的共振仍能波及表层。
- 工坊由[体素化](../../src/game/engine/voxelize.ts)生成资产，[实例化](../../src/game/engine/instance.ts)按放置编号产生部件。实例内部接触规则不直接替代街区承重。

改动时检查[切削](../../tests/fracture.test.mjs)、[结构](../../tests/structure.test.mjs)、[模型运行](../../tests/model-runtime.test.mjs)；逐件抽测之外必须从真实机位验证邻接遮挡、失托、再次受击和重建。
