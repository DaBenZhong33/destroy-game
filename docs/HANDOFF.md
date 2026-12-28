# 开发交接

**当前：[V2.13](milestones/V2.13.md) 已合并。** `codex/v2-foundation` 从 `594bd9f` 快进至 `b0d8144`。[独立复审](nyc/slide-recheck.md#独立复审)通过，保留该版作为装配室内前的对照。

**下一步：[V2.14 的 NYC-036 用途与模板](milestones/V2.14.md)，尚未开工。** 保持 20 栋固定样本，先区分逐层用途依据与模板推断。室内装配后复测逐栋坍塌、重开和多楼性能。

- [逐栋恢复](nyc/recovery/0fa7d6ad679c/README.md)：原候选参数 40/40，另验双楼归属、兼容与场景隔离。复算 `node scripts/nyc/recovery-report.mjs`。变更预览后须按新哈希取证，不沿用旧版结果。
- [物理专项](nyc/slide-recheck.md)：保留撞走底座后上层唤醒、无根件滑移和接地后恢复摩擦。509883 用 `node scripts/nyc/recovery.mjs --full 509883 --trace-source=o/109`，默认 1.6 米，不能换用 1.8 米补测。
- [性能对照](nyc/loads/README.md#独立复审)：`node scripts/nyc/load-report.mjs docs/nyc/loads/slide docs/nyc/loads/review`。两批均 9/9 达标，仍有长帧。硬件采样须独占机器。
- [保留限制](ISSUES.md)：I-05 卡顿风险；I-10 的 510185 默认实击、382407 旧复击和 455579 原 2 米瞄点仍失败。未测真机触屏、20 栋同时坍塌或跨区装卸。
