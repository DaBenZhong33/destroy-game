# SYS-06 建筑与 SYS-07 室内

[20 栋一梯两户试装](../nyc/interior-integration.md#20-栋一梯两户试装)只在独立布局中重排住宅。[楼梯间](../../src/game/interior/walkup.ts)按洞口长轴、梯前区方向、梯宽生成围墙与扶手，狭颈楼给绕柱步道留宽。保留 127667 专属户型；其余 19 栋按[连续板带](../../src/game/interior/wings.ts)的净宽、进深和入户方向选择一室、两室或紧凑型。均为样本推断，未扩展到全城。

[街区替换](../../src/game/city/district.ts)把快照中高 16.776 米的 719052 替换为高 7.75 米的 120 号样板，连轮廓也改变了。不要把样板当成实测结果，或为恢复实楼直接删掉回归场景。

[立面](../../src/game/city/facades.ts)读轮廓和高度，普通楼由编号选砖色，样板用固定色。[样板房间](../../src/game/world/apartment.ts)、[外壳](../../src/game/world/shell.ts)及[窗户](../../src/game/world/windows.ts)共同提供部件。其他楼没有完整室内，高层显示不代表可拆。

[实楼样本](../nyc/scene.md)从[独立档案](../../data/nyc/archive.json)和完整快照读取 20 栋。[分面布局](../../src/game/city/sample.ts)合并共线街边，[样本立面](../../src/game/city/sampleFacade.ts)在原环上排门窗。临街墙色优先取逐面观测，缺色明确回退。带门牌的首层与上部楼层共用分段坐标。[全楼生成](../nyc/structure.md)共用同一套墙带、柱梁、楼板和屋顶实体，不装配 120 号室内、灯牌或水塔。

[墙体拼接](../../src/game/world/frontage.ts)：同环相邻厚墙形成凸直角时，一面通长，另一面只缩短端块，优先保留临街面。碰撞盒以共同角点定位，显示沿原方向；相邻厚墙变为薄片后恢复全长。凹角、斜边、单面薄片不套用直角规则。新增生成器须验证[转角不重复占材、不漏缝](../milestones/V2.9.md#缺陷回归)。

[V2.11](../milestones/V2.11.md) 已确定楼板标高和预留洞口，[V2.14](../milestones/V2.14.md) 在同一结构上生成房间、楼梯、装修与陈设。按需加载室内细节时，须联查[步行与物理边界](world.md)、[承重](destruction.md)和[存档](persistence.md)，不能因卸载房间而移除楼体支撑或重置破坏。

回归查[公寓](../../tests/apartment.test.mjs)、[立面](../../tests/frontage.test.mjs)、[窗户](../../tests/windows.test.mjs)及[逐面测试](../../tests/nyc-sample.test.mjs)。

[实楼室内](../nyc/interior-integration.md)由 [assembly.ts](../../src/game/interior/assembly.ts) 逐栋接入正式蓝图。每间房的踢脚线、挂画、灯具、地板饰面、天花板及按用途放置的模型分件共享模板、楼号、层号和房号前缀。净开间内的 2 厘米饰面不替换承重板。完整像素画按彩格烘图、单盒碰撞，破损后只显示余料。独立查看器和漫游仍用于[原型验算](../nyc/interior-lab.md)。

[真实入口与店面](../nyc/storefront-entry.md)：结构档案的 `doorway` 保存入口净空，`box` 保存侧开门扇的实际实体，不能再跳过门的碰撞。首层玻璃无假内景图，临街营业区无高隔墙、门楣或挂画；地板、天花、灯具与陈设仍有实际承托。固定立面余料只由 `syncFronts` 绘制，脱落后交给通用残骸显示，避免透明玻璃重复叠加。

[上层窗与采光](../nyc/upper-windows.md)：721 片上层窗也使用真实透明玻璃，普通模板在临窗最近平行隔墙上开采光洞，保留窗下墙、过梁、端柱和房门。仅移除同墙上穿洞的挂画；部件按窗号稳定切分，保留原墙承托组。试装户型不套用普通模板的采光洞。默认布局的 284703 前翼仍为空置空间。
