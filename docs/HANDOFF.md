# 开发交接

**当前：[V2.12 动态坍塌](milestones/V2.12.md)已修正复审反馈的承重、残骸和侧移问题，待更新 NYC-030。** 仅限 20 栋。

- [跨栋接缝](nyc/structure.md#跨栋接缝)已修复，重跑 `node scripts/check-parts.mjs --sample` 检查离线实体盒。原布局 4 与 4-demo 不兼容，保留旧库。
- 旧证据不能用于复审。需更新连续步行和逐层接触图复测。127667 两击、无根孤岛与移动专项通过。
- [街景记录](nyc/streetscape.md)区分快照与模板。保留[墙角](milestones/V2.9.md#缺陷回归)与[地面](modules/destruction.md)回归，原街角与实楼分库。
- 离线预览 `#sample`、`#sample&custom` 分别使用 orchard20-5 和 orchard20-5-demo。旧档保留原库，导入拒绝。
- [已知限制](ISSUES.md)：结构是游戏推断，预留洞口不代表通行。不提前做多楼优化、恢复及室内装配。
