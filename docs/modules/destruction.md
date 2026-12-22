# SYS-01 破坏与体素

[目标选择](../../src/game/gameplay/target.ts)解析遮挡和首个落点，[破坏调度](../../src/game/destruction/collapse.ts)协调[切削](../../src/game/destruction/fracture.ts)、承重与残骸。显示碎屑不等于可继续命中的物理实体。

- [街区承重](../../src/game/destruction/structure.ts)分区与 120 号基础、楼层绑定。街具、临街面和路面另有[编号与装配约定](../../src/game/destruction/assemblies.ts)，改前缀会影响分类。
- 工坊由[体素化](../../src/game/engine/voxelize.ts)生成资产，[实例化](../../src/game/engine/instance.ts)按放置编号产生部件。实例内部接触规则不直接替代街区承重。

改动时检查[切削](../../tests/fracture.test.mjs)、[结构](../../tests/structure.test.mjs)、[模型运行](../../tests/model-runtime.test.mjs)；逐件抽测之外必须从真实机位验证邻接遮挡、失托、再次受击和重建。
