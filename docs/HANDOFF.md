# 开发交接

**当前：[V2.12 审查修复](milestones/V2.12.md#审查修复)。** 基于 `05027af` 独立修复，未合并。已完成承重、旧档失托和提前固定摩擦修复，待低门和薄残骸回归、最终预览取证与发布验证。实际设备的视角失控反馈仍需玩家复核；如复现，查看 `#check` 的 `preview.look` 与 `preview.lastSwing`。

- [跨栋接缝](nyc/structure.md#跨栋接缝)已修复，重跑 `node scripts/check-parts.mjs --sample` 检查离线实体盒。原布局 4 与 4-demo 不兼容，保留旧库。
- [8 个原失败落点](../tests/nyc-high-save.test.mjs)验证通过。[新证据](nyc/collapse/README.md)覆盖 40 次停稳原位备份、导出和复击重建，43,070 步无异常抬升。重建前进度与手动槽保留，未开展逐栋重开恢复。
- 类型检查、226 项单测、日常回归通过。[输入时序](../tests/input-timing.test.mjs)覆盖 10 至 144 Hz；[碰撞](../tests/locomotion.test.mjs)覆盖 605 组斜门、密集拼接、5 至 12 米残骸及开墙脱困；[真人控制](../tests/player-motion.test.mjs)覆盖起停、台阶、斜墙、跳跃和翻越。未测触屏真机。
- 时序预览 `a68249e` 双后端视角、连锤、触屏工具及 [127667 坍塌输入](../scripts/nyc/collapse-controls.mjs) 通过。尚未在本版重跑完整发布回归或 40 条精确位移实击。
- 交互预览 `b782e04` 串行复跑 40 条实击及夹取通过。发布回归仅双后端 `check-sample` 的正交换位失败，修正测试后单独重跑通过。未重录历史取证，未重跑九轮硬件基准。
- [街景记录](nyc/streetscape.md)区分快照与模板。保留[墙角](milestones/V2.9.md#缺陷回归)与[地面](modules/destruction.md)回归，原街角与实楼分库。
- 离线预览 `#sample`、`#sample&custom` 分别使用 orchard20-5 和 orchard20-5-demo。拒绝其他布局的旧档；同布局 V2.11 档仅在内存中迁移，不回写。
- [已知限制](ISSUES.md)：结构是游戏推断，预留洞口不代表通行。不提前做多楼优化、恢复及室内装配。
