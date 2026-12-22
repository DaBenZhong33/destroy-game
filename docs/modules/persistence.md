# SYS-11 存档与恢复

[主循环](../../src/game/app/main.ts)在场景稳定时采集玩家姿态、切口、应力、失效区、残余实体、损伤、残骸和灯牌。[存档入口](../../src/game/persistence/saves.ts)处理手动备份和导入导出，[数据库](../../src/game/persistence/database.ts)使用 IndexedDB。切换场景前应手动备份。

[快照校验](../../src/game/persistence/snapshot.ts)使用版本 2，区分 orchard-1 与 workshop，限制玩家坐标、部件和分区。工坊进度还绑定模型。扩城不能只放宽校验；先设计场景版本、稳定编号、跨区归属及旧档迁移或拒绝策略。

验收含[存档单测](../../tests/save.test.mjs)、[重开续玩](../../scripts/check-continuation.mjs)和[工坊隔离](../../scripts/check-workshop.mjs)。恢复后要能继续破坏，不只比较画面。
