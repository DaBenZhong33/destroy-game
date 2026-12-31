# 系统索引

> 游戏进度存档整体延期至基础玩法和性能优化稳定后。当前验收覆盖运行时破坏、复击、重建、场景切换和工坊模型资源，取消备份、读写、撤销重建、导入导出和迁移要求。旧进度库保持原样。下文涉及进度持久化的原验收项均为历史记录。

按任务选择专题。相关系统共用一页，只有已存在的实现才列源码入口。

| 编号 | 系统 | 现状和边界 |
| --- | --- | --- |
| SYS-01 | [破坏与体素](modules/destruction.md) · [Teardown 式流程](modules/teardown-destruction.md) | 普通场景沿用现有规则。[双柱试架](nyc/t0.md)对照新旧规则，[六层样楼](nyc/t1.md)按局部格号检查材质、切削和碰撞 |
| SYS-02 | [物理](modules/physics.md) | 灯牌、残骸、抓取与接触 |
| SYS-03 | [渲染](modules/rendering.md) | Three.js，WebGPU / WebGL 2 |
| SYS-04 | [地理数据](modules/city-data.md) | 单路口离线快照 |
| SYS-05 | [外观识别](modules/city-data.md) | 样本分面匹配、主墙分割与取色，人工复核已批准 |
| SYS-06 | [建筑生成](modules/building.md) | 原街角样板与独立的 20 栋实楼场景 |
| SYS-07 | [室内生成](modules/building.md) | 原街角样板与固定 20 栋的房间、楼梯、装修及陈设 |
| SYS-08 | [世界管理](modules/world.md) | 单场景，无动态分块 |
| SYS-09 | [道路与交通](modules/world.md) | 路口、[街具模板](nyc/streetscape.md)和停车，无车流 |
| SYS-10 | [地形与水体](modules/world.md) | 局部地面支撑，无城市地形与水体 |
| SYS-11 | [存档](modules/persistence.md) | 手动备份，原街角、实楼样本与工坊隔离 |
| SYS-12 | [性能](modules/rendering.md) | 单街区硬件基准 |

## 运行链路

1. [启动和主循环](../src/game/app/main.ts)选择原街角、[实楼样本](nyc/scene.md)或工坊。[场景装配](../src/game/world/scenes.ts)创建显示对象与初始蓝图，[世界状态](../src/game/world/state.ts)保存切口、承重、表面索引和残骸。
2. [操作输入](../src/game/ui/actions.ts)按事件时间送入[物理线程](../src/game/app/physicsWorker.ts)，在[固定步](../src/game/app/simulation.ts)内经[落锤时序](../src/game/gameplay/stroke.ts)查询目标。主线程按[显示数据](../src/game/app/frames.ts)更新场景，处理视角预览和工具反馈。同步检查入口及回退见[物理](modules/physics.md)。
3. 存档按部件标识恢复状态。改动生成器时联查编号、支撑、显示、命中和读档，不能只比较截图。

开发验证入口：[测试矩阵](../TESTING.md)、[命令定义](../package.json)。
