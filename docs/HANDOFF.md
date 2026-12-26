# 开发交接

**当前：[V2.11 建筑结构](milestones/V2.11.md)已获明确指派。** 基线 ca113fc，工作分支 codex/v2-11-structure，限 20 栋，不进入 V2.12。

- NYC-022 至 024 完成。[结构档案](nyc/structure.md)及全楼已接入 orchard20-4 与 orchard20-4-demo；已替换实楼高度锚点，接续 NYC-025 逐栋验收。原街角不变。
- [街景记录](nyc/streetscape.md)区分快照与模板。保留[墙角](milestones/V2.9.md#缺陷回归)与[地面](modules/destruction.md)回归，原街角与实楼分库。
- 离线预览 `#sample` 为 B 级商业街，`#sample&custom` 仅演示定制，旧档不迁移。类型检查、171 项单测、日常回归、35 次发布专项、20 组同机位对照检查和两版各九轮硬件基准通过。持续拆除最差 P99 从 16.9 升至 34.3 毫秒，仍低于 66.7 毫秒的验收线。
- [V2.9 证据](nyc/acceptance.md)及[已知限制](ISSUES.md)继续有效。街景验收不涵盖整楼坍塌或室内通行。
