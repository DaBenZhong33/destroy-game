# 开发交接

**当前：[V2.13](milestones/V2.13.md) NYC-034 已合入 14d7f5b 和 47c6c86。** A 复核 [40 份跨进程恢复](nyc/recovery/README.md)与 7,434 个刚体、50,434 个残骸盒，沿用 V2.12 留证路线 38 组及另改 2 组。接续 NYC-035，同协议硬件九轮与发布回归。不可提前进入 V2.14。

**[V2.12 审查修复](milestones/V2.12.md#审查修复)已合并至 `codex/v2-foundation`。** 合入版本 `0242527` 包含动态坍塌、第一人称交互及六项修复。预览 `ad785b6` 已重新取证。完整发布复跑 39 项通过，[硬件基准](milestones/V2.12.md#候选硬件复测)持续拆除三轮 P99 超限，暂不按性能达标交付。实际设备的视角失控反馈仍需玩家复核；如复现，查看 `#check` 的 `preview.look` 与 `preview.lastSwing`。

- [跨栋接缝](nyc/structure.md#跨栋接缝)已修复，重跑 `node scripts/check-parts.mjs --sample` 检查离线实体盒。原布局 4 与 4-demo 不兼容，保留旧库。
- [新证据](nyc/collapse/README.md)覆盖 40 次停稳原位备份、导出和复击重建，44,298 步无异常抬升。默认路线 36/40，通过[变更瞄点补测](milestones/V2.12.md#回归)另外 4 条。保留 [I-10](ISSUES.md) 原路线及无根件限制。此为 V2.12 留证，重开见上。
- 类型检查、234 项单测、日常回归、夹取重建和双后端 [127667 坍塌输入](../scripts/nyc/collapse-controls.mjs)通过。[碰撞](../tests/locomotion.test.mjs)覆盖斜门、宽堆、低门和薄残骸；[真人控制](../tests/player-motion.test.mjs)另测起停、跳跃和翻越，未测触屏真机。
- [街景记录](nyc/streetscape.md)区分快照与模板。保留[墙角](milestones/V2.9.md#缺陷回归)与[地面](modules/destruction.md)回归，原街角与实楼分库。
- 离线预览 `#sample`、`#sample&custom` 分别使用 orchard20-5 和 orchard20-5-demo。拒绝其他布局的旧档；同布局 V2.11 档仅在内存中迁移，不回写。
- [已知限制](ISSUES.md)：结构是游戏推断，预留洞口不代表通行。未装配通用室内。
