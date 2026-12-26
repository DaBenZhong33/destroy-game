# 开发交接

**当前：[V2.12 动态坍塌](milestones/V2.12.md) 已通过 NYC-027。** 基线 8c8af22 含 72af85b；仅限既有 20 栋。下一项 NYC-028，实触连锁与无接触对照。

- [跨栋接缝](nyc/structure.md#跨栋接缝)已修复，重跑 `node scripts/check-parts.mjs --sample` 检查离线实体盒。原布局 4 与 4-demo 不兼容，保留旧库。
- [局部坍塌与后续验证](milestones/V2.12.md)：局部按失托盒释放；单侧过载按偏心起倾，完全失托从静止下落。 [整楼失托与倾倒](../../tests/nyc-collapse.test.mjs)，类型检查、186 项阶段单测及日常回归通过。
- [街景记录](nyc/streetscape.md)区分快照与模板。保留[墙角](milestones/V2.9.md#缺陷回归)与[地面](modules/destruction.md)回归，原街角与实楼分库。
- 离线预览 `#sample`、`#sample&custom` 分别使用 orchard20-5 和 orchard20-5-demo。旧档保留原库，导入拒绝。
- [已知限制](ISSUES.md)：结构是游戏推断，预留洞口不代表通行。不提前做多楼优化、恢复及室内装配。
