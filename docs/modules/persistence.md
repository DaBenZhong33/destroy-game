# SYS-11 存档与恢复

[主循环](../../src/game/app/main.ts)在场景稳定时采集玩家姿态、切口、应力、失效区、残余实体、损伤、残骸和灯牌。[存档入口](../../src/game/persistence/saves.ts)处理手动备份和导入导出，[数据库](../../src/game/persistence/database.ts)使用 IndexedDB。切换场景前应手动备份。

[快照校验](../../src/game/persistence/snapshot.ts)使用版本 2。原街角 orchard-1、实楼样本 orchard20-6、定制演示 orchard20-6-demo、住宅试装 orchard20-6-walkup2 和 workshop 分库存档。实楼库名为 nyc- 加布局标识。保留 nyc-orchard20-1、nyc-orchard20-2、nyc-orchard20-3、nyc-orchard20-3-demo、nyc-orchard20-4、nyc-orchard20-4-demo、orchard20-5 系列及单栋试装 orchard20-6-walkup1 原库；旧档和其他布局的档不可导入。修改有存档的摆位、组合或子件编号时必须同步升级对应布局键。按当前布局校验部件与坐标，仅实楼部件按本栋高度加两米校验高层切口和残件，样本不接受原街角迁移、独立灯牌落地或样板应力。工坊进度还绑定模型。扩城前须设计跨区归属和旧档迁移或拒绝策略。

三种实楼布局允许在街道、退界区及当前已装配的 20 栋实楼轮廓内存档。轮廓沿用[玩家移动](../../src/game/gameplay/locomotion.ts)的脚印余量，须有本栋地坪编号；玩家最高落脚点按样本最高楼加两米限高，原街角和工坊仍限 12 米。备份前和恢复时另用 `walk.safe` 检查实际支承和净空。实楼滑移解裂允许残骸至第 5 级，其他场景至第 4 级。仍限 1,024 个刚体、固定余料与残骸合计 12,000 个实体盒，导入文件不超过 4 MiB。[存档回归](../../tests/nyc-high-save.test.mjs)保留 7 个街道外落点和 1 个高处落点。

V2.11 与 V2.12 的历史实楼同布局档可互认部件编号；布局 6 因门扇与室内改变而拒绝所有布局 5 的档。V2.12 [恢复](../../src/game/destruction/collapse.ts)时先还原切口、固定余料和已存残骸，再对仍在原位的实楼部件执行当前失托及失稳判定。迁移仅在内存进行，不回写旧档；新增残骸必须停稳后才能备份。已脱离的部分由固定余料清单排除，不重复释放。[旧档回归](../../tests/nyc-save-migration.test.mjs)先验证拒绝旧布局，再将 `8c8af22` 的 127667 未改位结构损伤作为当前布局测试输入；这不是导入迁移。

新版地面切口带 `thin: true` 和进深，使用竖向薄层。旧地面切口仍按原网格回放，在剩余材料上继续薄层切削。非地面部件不接受薄层标记。

验收含[存档单测](../../tests/save.test.mjs)、[重开续玩](../../scripts/check-continuation.mjs)、[路坑续挖](../../scripts/check-street.mjs)和[工坊隔离](../../scripts/check-workshop.mjs)。恢复后要能继续破坏，不只比较画面。
