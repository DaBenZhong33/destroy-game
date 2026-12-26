# 开发交接

**当前：[V2.12 动态坍塌](milestones/V2.12.md)已完成复审修正，待复核，未合并。** 仅限 20 栋，游戏及离线预览为 `ab14f19`。

- [跨栋接缝](nyc/structure.md#跨栋接缝)已修复，重跑 `node scripts/check-parts.mjs --sample` 检查离线实体盒。原布局 4 与 4-demo 不兼容，保留旧库。
- [40 条新记录](nyc/collapse/README.md)覆盖从出生点到复击的逐步轨迹、逐层残留与全场触底链。127667 保留两击后框架，28458 侧墙搭到基础，719052 换位符合限速。六栋独立复跑一致；搬运和中途重建通过。
- 类型检查、196 项单测、日常及完整发布回归通过。复核先运行 `node scripts/nyc/collapse-report.mjs`，浏览器复跑按[逐栋取证](milestones/V2.12.md#逐栋取证)串行执行。禁止用旧机位记录代替连续行走。坍塌中可能竖向防埋抬升，见 [I-09](ISSUES.md)。
- [街景记录](nyc/streetscape.md)区分快照与模板。保留[墙角](milestones/V2.9.md#缺陷回归)与[地面](modules/destruction.md)回归，原街角与实楼分库。
- 离线预览 `#sample`、`#sample&custom` 分别使用 orchard20-5 和 orchard20-5-demo。旧档保留原库，导入拒绝。
- [已知限制](ISSUES.md)：结构是游戏推断，预留洞口不代表通行。不提前做多楼优化、恢复及室内装配。
