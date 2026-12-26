# SYS-11 存档与恢复

[主循环](../../src/game/app/main.ts)在场景稳定时采集玩家姿态、切口、应力、失效区、残余实体、损伤、残骸和灯牌。[存档入口](../../src/game/persistence/saves.ts)处理手动备份和导入导出，[数据库](../../src/game/persistence/database.ts)使用 IndexedDB。切换场景前应手动备份。

[快照校验](../../src/game/persistence/snapshot.ts)使用版本 2。原街角 orchard-1、实楼样本 orchard20-5、定制演示 orchard20-5-demo 和 workshop 分库存档。实楼库名为 nyc- 加布局标识。保留 nyc-orchard20-1、nyc-orchard20-2、nyc-orchard20-3、nyc-orchard20-3-demo、nyc-orchard20-4 与 nyc-orchard20-4-demo；旧档和其他布局的档不可导入。修改有存档的摆位、组合或子件编号时必须同步升级对应布局键。按当前布局校验部件与坐标，仅实楼部件按本栋高度加两米校验高层切口和残件，样本不接受原街角迁移、独立灯牌落地或样板应力。工坊进度还绑定模型。扩城前须设计跨区归属和旧档迁移或拒绝策略。

新版地面切口带 `thin: true` 和进深，使用竖向薄层。旧地面切口仍按原网格回放，在剩余材料上继续薄层切削。非地面部件不接受薄层标记。

验收含[存档单测](../../tests/save.test.mjs)、[重开续玩](../../scripts/check-continuation.mjs)、[路坑续挖](../../scripts/check-street.mjs)和[工坊隔离](../../scripts/check-workshop.mjs)。恢复后要能继续破坏，不只比较画面。
