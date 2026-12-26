# SYS-02 物理与交互

[固定步时钟](../../src/game/app/clock.ts)驱动[夹取与物理步](../../src/game/gameplay/grab.ts)。Rapier 中[侧灯牌](../../src/game/physics/sign.ts)有独立姿态，[残骸](../../src/game/physics/rubble.ts)管理断裂后的实体。主循环把接触结果反馈给破坏系统。

当前[实楼样本](../nyc/destruction.md)能模拟失托部件掉落，不支持整楼坍塌。[V2.12](../milestones/V2.12.md) 计划接入楼体失稳、倾倒与撞击连锁，[V2.13](../milestones/V2.13.md) 再验证多楼负载与残骸恢复。

改变步进、碰撞盒或休眠时联查运动中命中、持握、释放、落地及恢复。散落物不能只更新显示而保留旧碰撞。回归见[残骸单测](../../tests/rubble.test.mjs)、[运动](../../scripts/check-moving.mjs)、[耐久](../../scripts/check-endurance.mjs)和[性能基准](../../TESTING.md)。
