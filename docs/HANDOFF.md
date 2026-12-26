# 开发交接

**当前：[V2.12 动态坍塌](milestones/V2.12.md)二次复审中。** 存档和脱困修正已通过日常回归，尚未合并。

- [跨栋接缝](nyc/structure.md#跨栋接缝)已修复，重跑 `node scripts/check-parts.mjs --sample` 检查离线实体盒。原布局 4 与 4-demo 不兼容，保留旧库。
- 旧记录复现 8 个存档拒绝坐标和 66 次突升。正在重新采集 40 条路线，未完成前不使用旧证据证明修正。
- 类型检查、201 项单测和日常回归已通过。待串行跑完实击、汇总、夹取和发布回归；按里程碑复核并更新 I-09。
- [街景记录](nyc/streetscape.md)区分快照与模板。保留[墙角](milestones/V2.9.md#缺陷回归)与[地面](modules/destruction.md)回归，原街角与实楼分库。
- 离线预览 `#sample`、`#sample&custom` 分别使用 orchard20-5 和 orchard20-5-demo。旧档保留原库，导入拒绝。
- [已知限制](ISSUES.md)：结构是游戏推断，预留洞口不代表通行。不提前做多楼优化、恢复及室内装配。
