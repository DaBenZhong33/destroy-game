# 开发交接

**当前：[V2.11 建筑结构](milestones/V2.11.md)四项完成。** 基线 ca113fc，独立分支 codex/v2-11-structure，限 20 栋，未进入 V2.12。

- [结构档案与逐栋验收](nyc/structure.md)含 20 栋部件和路径。重跑 `node scripts/nyc/structure.mjs`；变更生成器需复核差异及存档边界。实楼不再借高度固定，WorldState.buildingLoads 记录各盒支撑及失效，结构不运动。
- [街景记录](nyc/streetscape.md)区分快照与模板。保留[墙角](milestones/V2.9.md#缺陷回归)与[地面](modules/destruction.md)回归，原街角与实楼分库。
- 离线预览 `#sample`、`#sample&custom` 分别使用 orchard20-4 和 orchard20-4-demo。旧档保留原库，导入拒绝。类型检查、181 项单测、日常回归、逐件抽测、地面专项、双后端实楼与街景复测通过。未重跑整套发布回归或硬件基准。
- [已知限制](ISSUES.md)：结构是游戏推断，预留洞口不代表通行。动态坍塌与室内装配需另行指派。
