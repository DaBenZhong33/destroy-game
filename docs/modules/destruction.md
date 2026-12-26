# SYS-01 破坏与体素

[目标选择](../../src/game/gameplay/target.ts)解析遮挡和首个落点，[破坏调度](../../src/game/destruction/collapse.ts)协调[切削](../../src/game/destruction/fracture.ts)、承重与残骸。显示碎屑不等于可继续命中的物理实体。

- [街区承重](../../src/game/destruction/structure.ts)分区与 120 号基础、楼层绑定。街具、临街面和路面另有[编号与装配约定](../../src/game/destruction/assemblies.ts)，改前缀会影响分类。
- [实楼样本](../nyc/destruction.md)的临街面按楼连接，连通组下沿不高于 0.19 米或上沿不低于 10.5 米即有锚点。上部可独立固定，不能模拟整栋失稳。[V2.11](../milestones/V2.11.md) 计划改为从楼体构件追踪到地基的承重路径。
- 地面按 `groundPart` 识别道路、人行道、路缘和 120 号基础，不提高普通混凝土硬度。地面切削硬度 7，高于金属的 6；普通锤半径 7.5 厘米，普通锤和精凿从上方逐层凿入约 2.5 厘米。共振半径 65 厘米，进深参数 8.5 厘米，实际缺口随格点和边缘扰动变化。紧邻物体的共振仍能波及表层。
- 工坊由[体素化](../../src/game/engine/voxelize.ts)生成资产，[实例化](../../src/game/engine/instance.ts)按放置编号产生部件。实例内部接触规则不直接替代街区承重。

改动时检查[切削](../../tests/fracture.test.mjs)、[结构](../../tests/structure.test.mjs)、[模型运行](../../tests/model-runtime.test.mjs)；逐件抽测之外必须从真实机位验证邻接遮挡、失托、再次受击和重建。
