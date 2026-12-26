# SYS-02 物理与交互

[固定步时钟](../../src/game/app/clock.ts)驱动[夹取与物理步](../../src/game/gameplay/grab.ts)。Rapier 中[侧灯牌](../../src/game/physics/sign.ts)有独立姿态，[残骸](../../src/game/physics/rubble.ts)管理断裂后的实体。主循环把接触结果反馈给破坏系统。

[实楼样本](../nyc/destruction.md)从 WorldState.buildingLoads.failed 撤下失托实体，先更新静态碰撞、余料和缺件，再以原位静止状态生成局部连通刚体。样本地块不再填充隐形墙，基底及外圈覆盖背墙，玩家步行范围不变。

落块碰撞只采纳 Rapier 已施加冲量的接触，按步前接触点法向闭合速度和质量计算动能。每步每件取最强撞击；通过速度、材质与冷却检查且实际减材后才计入二次伤害，同步重算该栋支撑。检查模式 preview.impacts 保留步号、源件、刚体编号、接触点和受损件，重建清空。

改变步进、碰撞盒或休眠时联查运动中命中、持握、释放、落地及恢复。散落物不能只更新显示而保留旧碰撞。回归见[残骸单测](../../tests/rubble.test.mjs)、[运动](../../scripts/check-moving.mjs)、[耐久](../../scripts/check-endurance.mjs)和[性能基准](../../TESTING.md)。
