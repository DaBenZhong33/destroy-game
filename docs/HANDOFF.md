# 开发交接

**当前：[V2.12 动态坍塌](milestones/V2.12.md) NYC-026 至 030 已完成，等待复审。** 分支 codex/v2-12-collapse，基线 8c8af22，未推送或合并。限定既有 20 栋。

- [跨栋接缝](nyc/structure.md#跨栋接缝)已修复，重跑 `node scripts/check-parts.mjs --sample` 检查离线实体盒。原布局 4 与 4-demo 不兼容，保留旧库。
- [逐栋实击](nyc/collapse/README.md)对应预览 1d73441。40 条实击、160 帧、接触归因和负载对照齐全。复测按[取证说明](milestones/V2.12.md#逐栋取证)，搬运和运动中重建另跑 `node scripts/nyc/collapse.mjs --handling`。类型检查、190 项单测、日常、结构及完整发布回归通过。
- [街景记录](nyc/streetscape.md)区分快照与模板。保留[墙角](milestones/V2.9.md#缺陷回归)与[地面](modules/destruction.md)回归，原街角与实楼分库。
- 离线预览 `#sample`、`#sample&custom` 分别使用 orchard20-5 和 orchard20-5-demo。旧档保留原库，导入拒绝。
- [已知限制](ISSUES.md)：结构是游戏推断，预留洞口不代表通行。不提前做多楼优化、恢复及室内装配。
