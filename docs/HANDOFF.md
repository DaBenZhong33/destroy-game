# 开发交接

**[V2.13](milestones/V2.13.md) 统一验收未通过。** 候选只在 `codex/v2-13-benchmark`，基础分支仍为 594bd9f。B/C/D 已依次集成至 A，未推送。下一步原对话独立复审，不进 V2.14。

- [逐栋结果、合入与失败复现](nyc/physics-acceptance.md)：结构与 V2.12 实击引用原证据；本版 40 组重开续拆通过，沿用留证参数 38 组、追加补测 2 组。运行 `node scripts/nyc/recovery-report.mjs` 复核。默认参数与双楼临街墙限制见 [I-10](ISSUES.md)。
- [硬件前后对照](nyc/loads/README.md#集成后)：`node scripts/nyc/load-report.mjs docs/nyc/loads/before docs/nyc/loads/after` 退出 1，重叠三轮 P99 83.4、83.3、83.3 毫秒。复审重点是高负载求解、受撞唤醒和帧尾耗时；修改后须独占硬件重跑原协议。
- 最终离线预览哈希与重开取证一致。类型检查、252 项单测、完整发布回归 39 项通过。实楼与定制场景保留 orchard20-5 和 orchard20-5-demo；旧布局拒绝，同布局旧档仅在内存迁移。未测触屏真机、全街区同时坍塌或通用室内。
