# 开发交接

**当前：[V2.12 第一人称交互](milestones/V2.12.md#第一人称交互)。** 基于第四轮复核，未合并。输入切换、瞄准和触控工具双后端专项通过，尚需玩家在原设备复核失控反馈；如复现，查看 `#check` 的 `preview.look`。后续核对移动与翻越。

- [跨栋接缝](nyc/structure.md#跨栋接缝)已修复，重跑 `node scripts/check-parts.mjs --sample` 检查离线实体盒。原布局 4 与 4-demo 不兼容，保留旧库。
- [8 个原失败落点](../tests/nyc-high-save.test.mjs)验证通过。[新证据](nyc/collapse/README.md)覆盖 40 次停稳原位备份、导出和复击重建，43,070 步无异常抬升。重建前进度与手动槽保留，未开展逐栋重开恢复。
- 类型检查、207 项单测及日常回归通过。[移动专项](../tests/locomotion.test.mjs)覆盖 605 组斜门、密集拼接、5 至 12 米残骸及开墙脱困；按输入优先和角度细分搜索直线出口，不绕固定墙。[视角](modules/rendering.md)与落锤已测桌面和模拟触控双后端，未测触屏真机。
- 本轮抽跑 127667、284703、719052 局部及整楼路线通过，共 6,517 步。完整发布回归、夹取与 40 条实击对应原预览 `a7f4203`，按[逐栋取证](milestones/V2.12.md#逐栋取证)串行复跑。
- [街景记录](nyc/streetscape.md)区分快照与模板。保留[墙角](milestones/V2.9.md#缺陷回归)与[地面](modules/destruction.md)回归，原街角与实楼分库。
- 离线预览 `#sample`、`#sample&custom` 分别使用 orchard20-5 和 orchard20-5-demo。旧档保留原库，导入拒绝。
- [已知限制](ISSUES.md)：结构是游戏推断，预留洞口不代表通行。不提前做多楼优化、恢复及室内装配。
