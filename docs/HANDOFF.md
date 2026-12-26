# 开发交接

**当前：V2.10 [街景模板](milestones/V2.10.md)：NYC-021 待用户复核。** NYC-016 至 020 完成，[对照、通行、破坏、性能及人工投入](nyc/streetscape.md)已就绪。 等待用户确认效果与后续范围。

- 用户明确在既有 20 栋内推进 NYC-016 至 021。V2.9 视觉复核已批准，未批准扩产；不进入 V2.11，不引入动态交通。
- [街景记录](nyc/streetscape.md)区分快照与模板。保留[墙角](milestones/V2.9.md#缺陷回归)与[地面](modules/destruction.md)回归，原街角与实楼分库。
- 离线预览 #sample 为 B，#sample&custom 仅演示，旧档不迁移。类型检查、171 项单测、日常及发布 35 次专项、20 组对照页面检查和两版各九轮硬件基准通过。持续拆除最差 P99 从 16.9 上升至 34.3 ms。请复核本机 checks/streetscape/index.html；重建步骤见街景记录。
- [V2.9 证据](nyc/acceptance.md)及[已知限制](ISSUES.md)继续有效，历史视觉复核不代表本轮验收。
