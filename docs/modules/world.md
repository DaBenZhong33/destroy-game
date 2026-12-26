# SYS-08 世界、SYS-09 道路与 SYS-10 地形

[场景](../../src/game/world/scenes.ts)一次装配原街角、20 栋实楼样本或工坊。[蓝图](../../src/game/world/state.ts)冻结初始几何与部件，运行时由 WorldState 跟踪变化。[表面索引](../../src/game/world/surfaces.ts)与[移动](../../src/game/gameplay/locomotion.ts)需要同步缺损。

[街道边界](../../src/game/gameplay/walk.ts)让原街角沿街各向约 42 米可行走，实楼样本为 56 米并开放三个退界区域。[道路](../../src/game/city/road.ts)对原街角保留样板门槛特例。[街具](../../src/game/city/streets.ts)对原街角保留固定摆位，实楼由[分段](../../src/game/city/streetSegments.ts)、[模板](../../src/game/city/streetTemplates.ts)和[落位](../../src/game/city/streetLayout.ts)生成。两种实楼布局共用四组交通街牌及信号设施。树池格栅随地面贴花切除，树干、树冠及其他街具按实体盒破坏。槽编号不含斜线，分支种子不依赖其他树的遍历顺序。[物理边界](../../src/game/physics/sign.ts)读取同一蓝图的楼体和退界。地面支撑只适用局部，地面键 i × 256 + j 在扩大范围后可能重合。

分块前须设计完整建筑归属、跨区坐标及部件标识，联查 SYS-11。用[世界](../../tests/world.test.mjs)、[移动](../../tests/locomotion.test.mjs)和[街道](../../scripts/check-street.mjs)保留当前行为，另加跨界往返和卸载恢复测试。
