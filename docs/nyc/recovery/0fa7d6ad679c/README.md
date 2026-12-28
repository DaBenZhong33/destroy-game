# NYC-034 滑移整改重开记录

**按 `0b951a6` 的参数 40/40 通过。** 预览 SHA-256 `0fa7d6ad679c65b4f6cc76b2657063739dccd0494bc907e428a208270bf78088`，游戏修复 `6aafca8`。对照[旧候选](../README.md)逐组检查楼号、路线、内柱高度和直瞄开关。整楼 15298 和 382407 直瞄复击，内柱高度 28458 为 2.4 米、455579 为 1.8 米、510185 为 0.6 米，其余 1.6 米。509883 未追加改瞄点，常规组与[两次独立采样](../../slide-recheck.md#i-11-原路线)一致。

共 7,432 个刚体全部有根，50,429 个残骸盒。逐组稳定备份、完全关闭、同库新进程恢复，材料、来源、损坏、支撑和玩家摘要一致，位置、旋转与碰撞最大误差均为 0。重开后实际续拆减材并重建还原，20 组导出当前现场、20 组沿用稳定手动槽，最大导出 940,138 字节。通行探针 22 处阻挡、11 处高差、7 处可过，不代表全图可达。

与[失托整改](../623d0101ad5c/README.md)同参数对比，38 组残骸来源摘要相同；509883 整楼此前超时，731963 整楼切口和残骸摘要改变，刚体仍为 337，盒数 1,628 → 1,633，屋顶下降 13.255 → 13.367 米。此处对比的是不同版本的物理结果，不是同一存档重开误差。

## 逐栋结果

NYC-025 为历史结构失效件预期/实际，NYC-030 为历史实击留证，并非本轮重跑。NYC-034 两列为本版停稳刚体 / 盒和通行探针。末两列为本版整楼组进入停稳等待后的步数和屋顶下降。

| 楼号 | NYC-025 | NYC-030 | NYC-034 局部 | NYC-034 整楼 | 等待步 | 屋顶下降 m |
| --- | ---: | --- | --- | --- | ---: | ---: |
| 1158170 | [3083/3083](../../structure.md#逐栋验收) | [局部](../../collapse/b1158170-v1-local.json) / [默认](../../collapse/b1158170-v1-full.json) | [通过，2 / 3，阻挡](b1158170-v1-local.json) | [通过，508 / 3933，阻挡](b1158170-v1-full.json) | 1490 | 39.50 |
| 122442 | [1979/1979](../../structure.md#逐栋验收) | [局部](../../collapse/b122442-v1-local.json) / [默认](../../collapse/b122442-v1-full.json) | [通过，1 / 5，阻挡](b122442-v1-local.json) | [通过，490 / 3530，阻挡](b122442-v1-full.json) | 710 | 15.95 |
| 127667 | [595/595](../../structure.md#逐栋验收) | [局部](../../collapse/b127667-v1-local.json) / [默认](../../collapse/b127667-v1-full.json) | [通过，1 / 3，可过](b127667-v1-local.json) | [通过，245 / 1182，阻挡](b127667-v1-full.json) | 1060 | 14.37 |
| 15298 | [2070/2070](../../structure.md#逐栋验收) | [局部](../../collapse/b15298-v1-local.json) / [直瞄](../../collapse/b15298-v1-full.json) | [通过，1 / 3，高差](b15298-v1-local.json) | [通过，490 / 3598，阻挡](b15298-v1-full.json) | 770 | 16.01 |
| 175067 | [2668/2668](../../structure.md#逐栋验收) | [局部](../../collapse/b175067-v1-local.json) / [默认](../../collapse/b175067-v1-full.json) | [通过，3 / 5，阻挡](b175067-v1-local.json) | [通过，443 / 4088，高差](b175067-v1-full.json) | 720 | 15.64 |
| 28458 | [487/487](../../structure.md#逐栋验收) | [局部](../../collapse/b28458-v1-local.json) / [2.4 米](../../collapse/b28458-v1-full.json) | [通过，2 / 3，高差](b28458-v1-local.json) | [通过，286 / 1109，高差](b28458-v1-full.json) | 690 | 14.77 |
| 284703 | [716/716](../../structure.md#逐栋验收) | [局部](../../collapse/b284703-v1-local.json) / [默认](../../collapse/b284703-v1-full.json) | [通过，1 / 2，可过](b284703-v1-local.json) | [通过，206 / 1285，阻挡](b284703-v1-full.json) | 530 | 11.54 |
| 299184 | [841/841](../../structure.md#逐栋验收) | [局部](../../collapse/b299184-v1-local.json) / [默认](../../collapse/b299184-v1-full.json) | [通过，1 / 3，可过](b299184-v1-local.json) | [通过，289 / 1469，阻挡](b299184-v1-full.json) | 540 | 14.91 |
| 330336 | [1417/1417](../../structure.md#逐栋验收) | [局部](../../collapse/b330336-v1-local.json) / [默认](../../collapse/b330336-v1-full.json) | [通过，1 / 2，高差](b330336-v1-local.json) | [通过，285 / 2257，阻挡](b330336-v1-full.json) | 580 | 17.83 |
| 382407 | [1145/1145](../../structure.md#逐栋验收) | [局部](../../collapse/b382407-v1-local.json) / [默认](../../collapse/b382407-v1-full.json) | [通过，1 / 4，高差](b382407-v1-local.json) | [通过，311 / 1903，阻挡](b382407-v1-full.json) | 440 | 15.00 |
| 455579 | [1353/1353](../../structure.md#逐栋验收) | [局部](../../collapse/b455579-v1-local.json) / [2 米](../../collapse/b455579-v1-full.json) | [通过，1 / 3，阻挡](b455579-v1-local.json) | [通过，393 / 2322，阻挡](b455579-v1-full.json) | 390 | 15.62 |
| 464366 | [699/699](../../structure.md#逐栋验收) | [局部](../../collapse/b464366-v1-local.json) / [默认](../../collapse/b464366-v1-full.json) | [通过，1 / 3，阻挡](b464366-v1-local.json) | [通过，254 / 1290，阻挡](b464366-v1-full.json) | 420 | 14.43 |
| 509883 | [2342/2342](../../structure.md#逐栋验收) | [局部](../../collapse/b509883-v1-local.json) / [默认](../../collapse/b509883-v1-full.json) | [通过，1 / 3，高差](b509883-v1-local.json) | [通过，515 / 3663，高差](b509883-v1-full.json) | 1400 | 15.47 |
| 510185 | [2419/2419](../../structure.md#逐栋验收) | [局部](../../collapse/b510185-v1-local.json) / [0.6 米](../../collapse/b510185-v1-full.json) | [通过，1 / 2，可过](b510185-v1-local.json) | [通过，490 / 3753，阻挡](b510185-v1-full.json) | 910 | 15.04 |
| 552817 | [2896/2896](../../structure.md#逐栋验收) | [局部](../../collapse/b552817-v1-local.json) / [默认](../../collapse/b552817-v1-full.json) | [通过，1 / 2，高差](b552817-v1-local.json) | [通过，491 / 4168，阻挡](b552817-v1-full.json) | 900 | 16.58 |
| 719052 | [1402/1402](../../structure.md#逐栋验收) | [局部](../../collapse/b719052-v1-local.json) / [默认](../../collapse/b719052-v1-full.json) | [通过，1 / 4，阻挡](b719052-v1-local.json) | [通过，326 / 2326，阻挡](b719052-v1-full.json) | 400 | 14.38 |
| 731963 | [840/840](../../structure.md#逐栋验收) | [局部](../../collapse/b731963-v1-local.json) / [默认](../../collapse/b731963-v1-full.json) | [通过，2 / 5，阻挡](b731963-v1-local.json) | [通过，337 / 1633，高差](b731963-v1-full.json) | 800 | 13.37 |
| 788526 | [906/906](../../structure.md#逐栋验收) | [局部](../../collapse/b788526-v1-local.json) / [默认](../../collapse/b788526-v1-full.json) | [通过，3 / 5，可过](b788526-v1-local.json) | [通过，340 / 1762，高差](b788526-v1-full.json) | 900 | 14.70 |
| 92850 | [2204/2204](../../structure.md#逐栋验收) | [局部](../../collapse/b92850-v1-local.json) / [默认](../../collapse/b92850-v1-full.json) | [通过，1 / 3，可过](b92850-v1-local.json) | [通过，491 / 3700，阻挡](b92850-v1-full.json) | 770 | 15.41 |
| 93580 | [783/783](../../structure.md#逐栋验收) | [局部](../../collapse/b93580-v1-local.json) / [默认](../../collapse/b93580-v1-full.json) | [通过，1 / 2，可过](b93580-v1-local.json) | [通过，215 / 1393，阻挡](b93580-v1-full.json) | 460 | 14.26 |

## 边界与失败

- [382407 旧方案](b382407-v1-full-original.json)复击遮挡件 o/6 前后均为 0.004778 立方米。[455579 高 2 米](b455579-v1-full-original.json)临街墙下降 0.477444 米，未过 0.5 米。两项仍失败，均非本轮换路线。另见 [510185 默认实击失败](../../slide-recheck.md#交叉验证)。
- [双楼归属](b464366-v1-overlap.json)通过。471 体、2,659 盒，284703 和 464366 分别占 1,311 与 1,348 盒；复击 464366 后 284703 的残骸量仍为 262.746776 立方米。464366 临街墙加权上移 0.303 米，归属通过不代表该路线四类下降均达标。
- [兼容与隔离](compatibility.json)通过。旧档迁移保留原槽、拒绝错误布局、三场景分库、4 MiB 及上下 1 字节导入边界、数据库大对象重开。

## 复现

采集默认输出 checks/recovery，本次归档使用 `--record`。报告默认读同预览目录，无补测覆盖参数。最后一条回放旧失败，预期退出 1。

```powershell
node scripts/nyc/recovery.mjs
node scripts/nyc/recovery.mjs --multi
node scripts/nyc/recovery-compat.mjs
node scripts/nyc/recovery-report.mjs
node scripts/nyc/recovery.mjs --full --original 382407 455579
```
