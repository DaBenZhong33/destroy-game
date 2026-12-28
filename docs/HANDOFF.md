# 开发交接

**当前：[V2.14 室内预研](milestones/V2.14.md)已合入主线。** `codex/b-interior-lab` 的 `dc29f2a` 提供[独立户型与漫游](nyc/interior-lab.md)，未接入正式游戏。保留 [V2.13](milestones/V2.13.md) 通过[独立复审](nyc/slide-recheck.md#独立复审)的 `b0d8144` 作为装配前对照。

**下一步：[NYC-036 用途与模板](milestones/V2.14.md)。** 复用 `orchard-interior-lab-4`，核对 20 栋逐层用途依据与推断项。室内装配后复测逐栋坍塌、重开和多楼性能。

- [室内专项](nyc/interior-lab.md#批量验证)：`node scripts/interior/check.mjs` 复核四组布局，`node scripts/interior/walk.mjs --all` 复跑四组步行。独立角色从门内起步，不替代正式角色从街面入楼。
- [独立查看器](nyc/interior-lab.md#独立查看)与[漫游](nyc/interior-lab.md#第一人称漫游)：分别运行 `node examples/interior/build.mjs`、`node examples/interior/walk-build.mjs`，生成物不入库。
- [像素三联画](nyc/interior-lab.md#像素三联画)：`node examples/interior/walk-check.mjs` 复测点凿保色。正式装配时沿用彩色子盒与 2 厘米切削网格，勿重复绘制单色外盒；失托与保存另验。

- [逐栋恢复](nyc/recovery/0fa7d6ad679c/README.md)：原候选参数 40/40，另验双楼归属、兼容与场景隔离。复算 `node scripts/nyc/recovery-report.mjs`。变更预览后须按新哈希取证，不沿用旧版结果。
- [物理专项](nyc/slide-recheck.md)：保留撞走底座后上层唤醒、无根件滑移和接地后恢复摩擦。509883 用 `node scripts/nyc/recovery.mjs --full 509883 --trace-source=o/109`，默认 1.6 米，不能换用 1.8 米补测。
- [性能对照](nyc/loads/README.md#独立复审)：`node scripts/nyc/load-report.mjs docs/nyc/loads/slide docs/nyc/loads/review`。两批均 9/9 达标，仍有长帧。硬件采样须独占机器。
- [保留限制](ISSUES.md)：I-05 卡顿风险；I-10 的 510185 默认实击、382407 旧复击和 455579 原 2 米瞄点仍失败。未测真机触屏、20 栋同时坍塌或跨区装卸。
