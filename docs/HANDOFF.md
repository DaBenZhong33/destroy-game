# 当前交接

**V2.14 T1 已完成，T2 仍待开始。** 暂停菜单选择[六层样楼](nyc/t1.md)或直接打开 `#t1`。起点在门旁外墙，暂停后可前往二层楼板和室内隔墙，按 R 重建。`#check&t1` 下用 `preview.target()?.cell` 和 `preview.lastStrike?.cell` 对照准星和落锤格号。

运行 `node --test tests/local-grid.test.mjs tests/six-lab.test.mjs` 核对六种材料、逐层实击、楼梯往返和重建。构建预览后串行运行 `node scripts/voxel/t1.mjs` 和 `node scripts/voxel/t0.mjs`。样楼仍从旧实楼 `b15298-v1` 生成，M0 清理旧地图时需保留独立样楼及其复测。

**V2.14 T0 规则隔离已完成。** 暂停菜单的「双柱规则实验」默认使用体素连通。也可用 `#t0` 和 `#t0&rule=legacy` 直接对照。普通场景沿用 P3 规则。切换规则会重建，退出实验会重新加载来源场景。

运行 `node --test tests/rule-lab.test.mjs` 检查旧规则调用次数、静态脱离、复击和跨线程记录。构建预览后串行运行 `node scripts/voxel/t0.mjs`，核对[试玩复测](nyc/t0.md#试玩复测)。`#check&t0` 可读 `preview.cutLog`。

P3 正式预览默认按 60 Hz 在物理线程实时求解。[复测与限制](nyc/p3.md#修复后复测)记录了首显变慢、长帧和输入确认延迟。当前数据限于实楼混合破坏与残骸互撞两组。

正式预览运行 `node scripts/voxel/p3-live.mjs` 和 `node scripts/voxel/p3-scenes.mjs` 检查线程隔离及实击。先用 `node scripts/build-preview.mjs --p3` 构建测试页，再分别运行 `node scripts/voxel/p3.mjs checks/p3.json` 和 `node scripts/voxel/p3-stall.mjs` 核对三轮计时与阻塞时的求解。浏览器检查串行运行。`#check&steps`、`#check&sync` 和 `#check&bench` 使用同步路径。固定件仅改动材质或凹痕时也要登记变更编号。

独立样楼按 [I-15 新基线](nyc/p2.md#i-15-修复复测)复测。运行 `node scripts/voxel/six.mjs --p2` 检查四秒回放，再加 `--settle` 检查四组 30 秒自然休眠。10 米默认组 282 块，互撞复裂 137 次。保留全部力事件订阅。无配筋两组四秒离线计算各约 15.6 秒，后续关注体素碰撞成本。正常回放仍只展示首撞后约四秒。

独立样楼调参时仅参数区滚动。修改回放后用 `node scripts/voxel/six.mjs --lab --build-only` 重建，再用 `node scripts/voxel/check-drop.mjs` 检查六种视口及两套回放操作。

[耐久检查](nyc/p2.md#运动与重建)换位前后均等 72 步让眼高稳定，保留 0.5% 漂移线。连击按实际落锤步核对，画面提示单独采样。

原街角绿柱锤击后和范围破坏后均已实测 A、D 连续换向，后者有 5 组残骸。已修复地面反向滑行。较长时间按不动尚未复现，再现时对照输入时间、物理步和玩家净空。

游戏进度存档整体延期至基础玩法和性能优化稳定后。当前验收覆盖运行时破坏、复击、重建、场景切换和工坊模型资源，取消备份、读写、撤销重建、导入导出和迁移要求。旧进度库保持原样。下文涉及进度持久化的原验收项均为历史记录。

地图按[新任务表](milestones/V2.14.md#任务表)接续。T4 后先做 [M0](nyc/block.md#m0-清除旧地图)，清除默认街角、实楼三种布局及相关入口，保留可独立进入的 T1 六层样楼。旧地图仍在，临时入口建议使用内置模型工坊。M1 起逐栋设计。M8 后进入 T6，T5 和旧 20 栋后续任务均不阻塞。

M3 后的 [MAT1](nyc/block.md#mat1-共享材质外观) 必须同步覆盖 `#t1` 六层样楼全楼和新街区白模。`drop.html` 仅供参考，不得照搬。提交两处可操作试玩、改动前后同机位对照图和破坏录像，等用户明确确认视觉后再完成 MAT1、进入 M4。

钢筋无需独立碰撞体。原街角雨棚下绿柱连击用 `node scripts/voxel/u2-hammer.mjs` 复核，追加 `--timing` 可关闭像素回读测命中帧间隔。后续性能专项需固定六场景、连续拆楼和互撞复裂输入，分项采样求解、连通分组、碰撞体重建及绘制，三轮取中位数。
