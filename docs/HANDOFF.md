# 开发交接

**[V2.13](milestones/V2.13.md) 第二轮整改已通过约定路线，待原对话独立复审。** A 分支 `codex/v2-13-benchmark`，未改基础分支。不推送、不进 V2.14。

- [滑移整改](nyc/slide-recheck.md)：`a936478` 快进 B 的 `6aafca8`，保留上轮 P1。509883 原 1.6 米两次 1,400 步停稳，闭环复核命令 `node scripts/nyc/recovery.mjs --full 509883 --trace-source=o/109`。
- [逐栋](nyc/recovery/0fa7d6ad679c/README.md)按原候选参数 40/40，双楼和兼容通过。复算 `node scripts/nyc/recovery-report.mjs`。I-10 限制未解除，510185 默认实击及 382407、455579 更早的恢复方案仍失败。
- 同一预览通过 267 项单测、日常、发布 39 项和[硬件九轮](nyc/loads/README.md#滑移整改复验)。重叠最差 P99 33.5 → 66.6 → 66.1 毫秒，仍有卡顿风险。复算 `node scripts/nyc/load-report.mjs docs/nyc/loads/support docs/nyc/loads/slide`。
