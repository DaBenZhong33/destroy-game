# 开发交接

**当前：[V2.11 建筑结构](milestones/V2.11.md)复审通过，已合并至 `codex/v2-foundation`。** [接缝修复与复测](milestones/V2.11.md#接缝复测)对应 `72af85b`，限 20 栋，未进入 V2.12。

- [跨栋接缝](nyc/structure.md#跨栋接缝)已修复，重跑 `node scripts/check-parts.mjs --sample` 检查离线实体盒。原布局 4 与 4-demo 不兼容，保留旧库。
- [结构档案与逐栋验收](nyc/structure.md)含 20 栋部件和路径。重跑 `node scripts/nyc/structure.mjs`；变更生成器需复核差异及存档边界。实楼不再借高度固定，WorldState.buildingLoads 记录各盒支撑及失效，结构不运动。
- [街景记录](nyc/streetscape.md)区分快照与模板。保留[墙角](milestones/V2.9.md#缺陷回归)与[地面](modules/destruction.md)回归，原街角与实楼分库。
- 离线预览 `#sample`、`#sample&custom` 分别使用 orchard20-5 和 orchard20-5-demo。旧档保留原库，导入拒绝。类型检查、183 项单测、日常回归、逐件抽测、双后端实楼实击通过。地面与街具专项为布局 4 的结果，本次未重跑整套发布回归或硬件基准。
- [已知限制](ISSUES.md)：结构是游戏推断，预留洞口不代表通行。动态坍塌与室内装配需另行指派。

## 对话 B 并行预研

独立分支 `codex/b-interior-lab` 基于 `8c8af22`，不改变上面的主线交接。[家具库与户型](nyc/interior-lab.md)通过类型检查、室内专项及 `node scripts/interior/check.mjs`。模板 orchard-interior-lab-3 含 26 款家具和四种装修；三栋狭颈楼 72 间已按原位置恢复，几何检查不替代实际步行。待 NYC-035 后再正式对接。

用 `node examples/interior/build.mjs` 重建[独立查看器](nyc/interior-lab.md#独立查看)，再执行 `node examples/interior/check.mjs` 复核离线画布。生成物不入库。

[第一人称原型](nyc/interior-lab.md#第一人称漫游)用 `node examples/interior/walk-build.mjs` 构建，`node scripts/interior/walk.mjs --all` 复跑四组完整步行。独立角色不是正式游戏物理，未从街面做破坏后复测。
