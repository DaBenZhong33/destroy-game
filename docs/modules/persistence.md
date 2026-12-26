# SYS-11 存档与恢复

[主循环](../../src/game/app/main.ts)在场景稳定时采集玩家姿态、切口、应力、失效区、残余实体、损伤、残骸和灯牌。[存档入口](../../src/game/persistence/saves.ts)处理手动备份和导入导出，[数据库](../../src/game/persistence/database.ts)使用 IndexedDB。切换场景前应手动备份。

[快照校验](../../src/game/persistence/snapshot.ts)使用版本 2。原街角 orchard-1、实楼样本 orchard20-2 和 workshop 分库存档，样本数据库为 nyc-orchard20-2。墙角尺寸修正后，旧库 nyc-orchard20-1 保留，旧布局存档不导入新布局。按当前布局校验部件与坐标，样本不接受原街角迁移、独立灯牌落地或样板应力。工坊进度还绑定模型。扩城前须设计跨区归属和旧档迁移或拒绝策略。

新版地面切口带 `thin: true` 和进深，使用竖向薄层。旧地面切口仍按原网格回放，在剩余材料上继续薄层切削。非地面部件不接受薄层标记。

验收含[存档单测](../../tests/save.test.mjs)、[重开续玩](../../scripts/check-continuation.mjs)、[路坑续挖](../../scripts/check-street.mjs)和[工坊隔离](../../scripts/check-workshop.mjs)。恢复后要能继续破坏，不只比较画面。
