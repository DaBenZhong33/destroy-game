# NYC-035 楼体物理验收

**室内装配前对照为合入版 `b0d8144`。** 见[独立复审](slide-recheck.md#独立复审)、[逐栋恢复](recovery/0fa7d6ad679c/README.md)与[性能记录](loads/README.md#独立复审)。以下保留原候选 `0b951a6` 的结果和路线。

**原候选追加优化后九轮全部达标。** [原始记录](loads/README.md#追帧与对象复用)按同一硬件、操作、画质和指标逐轮复核。初次集成重叠 P99 83.4、83.3、83.3 毫秒，第一次追加优化 50.1、50.0、66.8 毫秒仍超限，最终 33.5、33.5、33.4 毫秒。平均帧率与最长帧均通过。

- 基础 594bd9f；A 基线 6047d48，B 6c0b1f8，C a9e8e6e，D 14d7f5b、47c6c86。A 分支 `codex/v2-13-benchmark` 依次快进；初次集成采样 HEAD 4f1bd98，追加优化 3a03cfe、a19ea70，未更改基础分支。
- [优化对照](../../tests/nyc-load.test.mjs)：原集成与追加优化留证的每步命中、计数和屋顶位移一致。双后端 `node scripts/nyc/collapse.mjs --controls`（另加 `--webgl`）、`--handling`、`node scripts/nyc/collision-overlap.mjs`、`node scripts/nyc/rubble-510185.mjs` 均通过。重跑 44 份恢复及失败取证，只有预览哈希和浏览器进程编号变化。
- 发布预览 SHA-256 `568c3fb5ff081ece009528311562e905e1c05509253810ea9d1c7ac6583e82ff`。`npm.cmd run test:release` 通过类型检查、256 项单测、离线预览和 39 项发布专项。`node scripts/nyc/recovery-report.mjs` 复核 40 组、双楼与兼容性记录通过，7,434 个刚体、50,434 个残骸盒，重开位置、旋转及碰撞盒误差最大值均为 0。
- 本轮未重新采样旧 60 秒路线，未做触屏真机、任意落锤穷举、20 楼同时坍塌或跨区装卸。

## 逐栋证据

[固定样本](sites.md)共 20 栋。NYC-025 列为整楼撤基础后的失效件数（预期/实际），详见[结构清单](../../data/nyc/structure.json)。NYC-030 为 [V2.12 实击](collapse/README.md)，不是本次重跑。NYC-034 为[本版跨进程恢复](recovery/README.md)，含实击、停稳、备份、原库重开、续拆与重建。最后两列来自本版整楼组。表内各组均通过所列路线；直瞄指复击直接瞄准首个命中件，米数为内柱瞄准高度（默认 1.6 米）。

| 楼号 | NYC-025 | NYC-030 | NYC-034 | 屋顶下降 m | 刚体 |
| --- | ---: | --- | --- | ---: | ---: |
| 1158170 | [3083/3083](structure.md#逐栋验收) | [局部](collapse/b1158170-v1-local.json) / [默认](collapse/b1158170-v1-full.json) | [局部](recovery/b1158170-v1-local.json) / [默认](recovery/b1158170-v1-full.json) | 38.15 | 508 |
| 122442 | [1979/1979](structure.md#逐栋验收) | [局部](collapse/b122442-v1-local.json) / [默认](collapse/b122442-v1-full.json) | [局部](recovery/b122442-v1-local.json) / [默认](recovery/b122442-v1-full.json) | 15.91 | 490 |
| 127667 | [595/595](structure.md#逐栋验收) | [局部](collapse/b127667-v1-local.json) / [默认](collapse/b127667-v1-full.json) | [局部](recovery/b127667-v1-local.json) / [默认](recovery/b127667-v1-full.json) | 14.35 | 245 |
| 15298 | [2070/2070](structure.md#逐栋验收) | [局部](collapse/b15298-v1-local.json) / [直瞄](collapse/b15298-v1-full.json) | [局部](recovery/b15298-v1-local.json) / [直瞄](recovery/b15298-v1-full.json) | 15.42 | 491 |
| 175067 | [2668/2668](structure.md#逐栋验收) | [局部](collapse/b175067-v1-local.json) / [默认](collapse/b175067-v1-full.json) | [局部](recovery/b175067-v1-local.json) / [默认](recovery/b175067-v1-full.json) | 15.63 | 444 |
| 28458 | [487/487](structure.md#逐栋验收) | [局部](collapse/b28458-v1-local.json) / [2.4 米](collapse/b28458-v1-full.json) | [局部](recovery/b28458-v1-local.json) / [2.4 米](recovery/b28458-v1-full.json) | 14.78 | 286 |
| 284703 | [716/716](structure.md#逐栋验收) | [局部](collapse/b284703-v1-local.json) / [默认](collapse/b284703-v1-full.json) | [局部](recovery/b284703-v1-local.json) / [默认](recovery/b284703-v1-full.json) | 11.54 | 206 |
| 299184 | [841/841](structure.md#逐栋验收) | [局部](collapse/b299184-v1-local.json) / [默认](collapse/b299184-v1-full.json) | [局部](recovery/b299184-v1-local.json) / [默认](recovery/b299184-v1-full.json) | 14.91 | 289 |
| 330336 | [1417/1417](structure.md#逐栋验收) | [局部](collapse/b330336-v1-local.json) / [默认](collapse/b330336-v1-full.json) | [局部](recovery/b330336-v1-local.json) / [默认](recovery/b330336-v1-full.json) | 17.80 | 285 |
| 382407 | [1145/1145](structure.md#逐栋验收) | [局部](collapse/b382407-v1-local.json) / [默认](collapse/b382407-v1-full.json) | [局部](recovery/b382407-v1-local.json) / [直瞄](recovery/b382407-v1-full.json) | 14.98 | 311 |
| 455579 | [1353/1353](structure.md#逐栋验收) | [局部](collapse/b455579-v1-local.json) / [2 米](collapse/b455579-v1-full.json) | [局部](recovery/b455579-v1-local.json) / [1.8 米](recovery/b455579-v1-full.json) | 15.60 | 393 |
| 464366 | [699/699](structure.md#逐栋验收) | [局部](collapse/b464366-v1-local.json) / [默认](collapse/b464366-v1-full.json) | [局部](recovery/b464366-v1-local.json) / [默认](recovery/b464366-v1-full.json) | 14.44 | 254 |
| 509883 | [2342/2342](structure.md#逐栋验收) | [局部](collapse/b509883-v1-local.json) / [默认](collapse/b509883-v1-full.json) | [局部](recovery/b509883-v1-local.json) / [默认](recovery/b509883-v1-full.json) | 15.47 | 515 |
| 510185 | [2419/2419](structure.md#逐栋验收) | [局部](collapse/b510185-v1-local.json) / [0.6 米](collapse/b510185-v1-full.json) | [局部](recovery/b510185-v1-local.json) / [0.6 米](recovery/b510185-v1-full.json) | 15.16 | 490 |
| 552817 | [2896/2896](structure.md#逐栋验收) | [局部](collapse/b552817-v1-local.json) / [默认](collapse/b552817-v1-full.json) | [局部](recovery/b552817-v1-local.json) / [默认](recovery/b552817-v1-full.json) | 16.34 | 491 |
| 719052 | [1402/1402](structure.md#逐栋验收) | [局部](collapse/b719052-v1-local.json) / [默认](collapse/b719052-v1-full.json) | [局部](recovery/b719052-v1-local.json) / [默认](recovery/b719052-v1-full.json) | 14.36 | 326 |
| 731963 | [840/840](structure.md#逐栋验收) | [局部](collapse/b731963-v1-local.json) / [默认](collapse/b731963-v1-full.json) | [局部](recovery/b731963-v1-local.json) / [默认](recovery/b731963-v1-full.json) | 13.26 | 337 |
| 788526 | [906/906](structure.md#逐栋验收) | [局部](collapse/b788526-v1-local.json) / [默认](collapse/b788526-v1-full.json) | [局部](recovery/b788526-v1-local.json) / [默认](recovery/b788526-v1-full.json) | 14.70 | 340 |
| 92850 | [2204/2204](structure.md#逐栋验收) | [局部](collapse/b92850-v1-local.json) / [默认](collapse/b92850-v1-full.json) | [局部](recovery/b92850-v1-local.json) / [默认](recovery/b92850-v1-full.json) | 15.44 | 491 |
| 93580 | [783/783](structure.md#逐栋验收) | [局部](collapse/b93580-v1-local.json) / [默认](collapse/b93580-v1-full.json) | [局部](recovery/b93580-v1-local.json) / [默认](recovery/b93580-v1-full.json) | 14.25 | 215 |

### 失败与复现

- V2.12 默认 36/40，另四组见[原验收](../milestones/V2.12.md#回归)。本版沿用当时通过的 40 组参数，38 组通过，另两组调整复击或内柱高度后通过。不能写成默认 38/40 或任意击法均通过。
- `node scripts/nyc/recovery.mjs --full --original 382407 455579`：[382407](recovery/b382407-v1-full-original.json) 擦中遮挡件后目标未减材；[455579](recovery/b455579-v1-full-original.json) 内柱高 2 米时临街墙下降 0.459 米。去掉 --original 复测表内方案。其余改瞄点组未全量重测默认参数。
- `node scripts/nyc/collapse.mjs --full 510185` 仍只有 0.187 米临街墙下降。另一路线 `node scripts/nyc/rubble-510185.mjs` 已修复无根残骸，不能抵消默认失败。详见[休眠](rubble-sleep.md)、[碰撞](collision.md)。
- `node scripts/nyc/recovery.mjs --multi` 的 [464366 双楼组](recovery/b464366-v1-overlap.json)临街墙加权上移 0.303 米，只验证双楼同时运动、跨进程恢复和续拆不串楼，不替代单楼四类下降判据。
