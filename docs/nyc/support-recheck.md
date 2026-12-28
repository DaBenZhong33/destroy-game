# V2.13 失托整改复验

原候选 `0b951a644f0b635673d1ecdf92e9b34c0e45a094` 经独立复审发现 P1：读档后夹持第三件撞走底座，上层未在持握期间下落，非实楼松手后仍悬空且误报稳定。A 仅快进至 B 的直接子提交 `29e12253c83ed2c54e441a3b740b492e0816a38b`，审查了[支撑接触](../../src/game/physics/grounding.ts)和[撞击处理](../../src/game/physics/rubble.ts)。本次预览 SHA-256 为 `623d0101ad5c458690b12ebdb4fa32214b5638b9d60716b50f905f27194c899b`。原候选的[逐栋汇总](physics-acceptance.md)、[重开记录](recovery/README.md)及[性能记录](loads/README.md#追帧与对象复用)不作为新预览证据。

## NYC-034

[逐栋原始记录与复现](recovery/623d0101ad5c/README.md)原候选参数 39/40；509883 整楼 12,000 步未停稳，追加改瞄点方案后 40 组跨进程重开通过，不抵消失败。双楼及兼容通过。

## NYC-032

先记录被撞底座直接托住的休眠件，再以实际碰撞盒判定该接触是否失去支撑，沿堆叠逐层处理。不等待松手或全场稳定，不以扩大邻域代替实体接触。原 6 毫米间隙和法线判据不变。

A 在本工作树直接执行原外部脚本，退出 0。脚本 SHA-256 `44a2b4f12bc53829c353f986843adf9a9993267f1ac578d2b7564fb6c782349d`，未编辑。两种模式分别指有、无建筑角色的最小场景，不是两次完整街区回放。开始上层中心 Y 均为 0.738850 米，底座无劈裂。读档组原来持握时 Y 为 0.739 米，现已落地。

类型检查、263 项单测和 `npm.cmd test` 通过。`node scripts/nyc/rubble-510185.mjs` 八击 810 步停稳，490 件均有根；`node scripts/nyc/collision-overlap.mjs` 第 660 步 471 体、2,659 个材料盒与碰撞盒、34 次实际减材，无无根件或失托固定件。`node scripts/nyc/collapse.mjs --handling` 夹取搬动 2.364 米，重建清空 141 体。

**仍失败**：`node scripts/nyc/collapse.mjs --full 510185` 默认整楼临街墙下降 0.147886 米，另三项 1.821、7.956、15.030 米。不得用八击专项或改变内柱高度后的恢复结果代替。

| 模式 | 读档 | 底座 X m | 夹持 360 步上层 Y m | 松手再 600 步 Y m | 两次支承 | 最终稳定 |
| --- | --- | ---: | ---: | ---: | --- | --- |
| 实楼 | 否 | 5.463276 | 0.246431 | 0.246431 | 地面 | 是 |
| 实楼 | 是 | 5.383008 | 0.246431 | 0.246431 | 地面 | 是 |
| 非实楼 | 否 | 5.463276 | 0.246431 | 0.246431 | 地面 | 是 |
| 非实楼 | 是 | 5.383008 | 0.246431 | 0.246431 | 地面 | 是 |

[仓内六例](../../tests/nyc-support-impact.test.mjs)复核持握与释放、多层、底座未移走及 3 厘米近邻；[A 独立远堆](../../tests/nyc-support-isolation.test.mjs)另对 8 米外的两块逐步检查，960 步未解除固定、未移位且仍有支撑。共 7/7。

```powershell
node "C:/Users/yanfa/.codex/visualizations/2026/12/28/01a2ba31-95b4-71a0-9067-cbd5bca003c0/v213-support-repro.mjs"
node --test tests/nyc-support-impact.test.mjs tests/nyc-support-isolation.test.mjs
```
