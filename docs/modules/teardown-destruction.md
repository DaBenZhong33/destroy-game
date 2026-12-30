# Teardown 式体素破坏

本页记录先实现的破坏基线。目标是复现《Teardown》公开可确认的简单流程，再决定是否恢复建筑承重计算。文中的“原作事实”来自主创访谈、官方制作指南和官方 API。没有公开证据的内部细节会单独标出，不能把工程实现建议当成原作源码。

## 一句话模型

```text
命中体素
  -> 删除体素
  -> 按面连接重新分组
  -> 仍连着静态世界的部分保持静态
  -> 脱离部分转为动态刚体
  -> 刚体碰撞和重力继续运行
  -> 新的碰撞或工具命中再次删除体素并重新分组
```

原作不把整栋楼的自重、柱墙承载比例、重心力矩或材料应力传递作为倒塌条件。主创明确举过只剩一个连接体素时建筑仍可保持连接的例子，并说明没有实现通用结构应力分配。[主创访谈逐字稿，10:50 至 12:17](https://softwareengineeringdaily.com/wp-content/uploads/2024/12/SED1772-Teardown.txt)

这条规则是玩法决定。玩家可以预判“最后一个连接点”什么时候会被切断。体素引擎、碰撞和对象拆分本身仍然很复杂，简单的是失稳条件。

## 公开确认的技术事实

| 领域 | 可确认内容 | 证据 |
| --- | --- | --- |
| 体素单位 | 主创访谈提到典型体素约为 10 厘米。每个对象拥有自己的局部体素网格，整个对象可以在世界中自由平移和旋转。 | [Software Engineering Daily 访谈](https://softwareengineeringdaily.com/wp-content/uploads/2024/12/SED1772-Teardown.txt) |
| 物体表示 | Shape 是体素对象，且始终属于 Body。一个 Body 可以拥有多个 Shape。Body 可以是 static 或 dynamic，只有 dynamic Body 受物理影响。 | [官方 API 的 Body 和 Shape](https://teardowngame.com/modding/api.html#Body) |
| 碰撞 | 主创在 GDC 访谈中说明碰撞使用 CPU 上的 voxel-versus-voxel，渲染走 GPU。它不是每个体素一个刚体。 | [Game Developer 访谈](https://www.gamedeveloper.com/design/how-beautiful-voxels-laid-the-way-for-i-teardown-s-i-heist-y-framework) |
| 连接规则 | 同一网格内只有面连接才算连接。只接触边或角不算粘连。 | [官方制作指南的 Voxel Connectivity](https://www.teardowngame.com/modding/index.html) |
| 分裂 | `SplitShape(shape, removeResidual)` 按连通性把一个 Shape 拆成多个 Shape。可选移除小的残余碎块。 | [官方 `SplitShape` API](https://teardowngame.com/modding/api.html#SplitShape) |
| 静态脱离 | `IsStaticShapeDetached` 用于判断静态 Shape 是否出现脱离部分。`IsShapeDisconnected` 表示 Shape 内部有脱离部分，两者语义不同。 | [官方 API](https://teardowngame.com/modding/api.html#IsStaticShapeDetached) |
| 形状归属 | Shape 在破坏过程中可以转移到新的 Body。Shape 是否 broken 与是否转移到新 Body 不是同一个状态。 | [官方 `GetShapeBody` 和 `IsShapeBroken` API](https://teardowngame.com/modding/api.html#GetShapeBody) |
| 开洞 | `MakeHole` 按软、中、硬材质使用不同半径删除体素，并返回删除的体素数。 | [官方 `MakeHole` API](https://teardowngame.com/modding/api.html#MakeHole) |
| 关节和网络 | 主创技术博客说明破坏事件会改变体素、创建新对象、转移对象归属并处理关节。多人模式使用确定性的破坏命令同步，而不是直接发送全部体素数据。 | [Voxagon 技术博客](https://blog.voxagon.se/2026/03/13/teardown-multiplayer.html) |

## 不能从公开资料确定的内容

以下内容没有可靠的原作公开公式或源代码，后续实现只能视为项目参数。

- 落地后再次破碎的冲量公式、速度阈值和冷却时间。
- 每次工具命中是否总会立即重新分裂 Shape。
- 碰撞体使用的内部加速结构、宽相筛选和体素遍历顺序。
- 原作是否对特定任务物体设置了额外的不可破坏区域或脚本规则。
- 每个 Shape 的碎片数量上限、休眠策略和碎片回收策略。
- 原作是否对整栋房子使用单个 Shape，还是使用多个墙、楼板和附件 Shape。

因此，项目不应把当前的 `4.6 m/s`、`240` 个结构刚体或 `1.45 m` 跨度写成 Teardown 参数。它们属于现有项目的性能和观感参数，采用新流程后需要重新测量。

## 目标数据模型

### 统一基础体素尺寸

[D-12](../DECISIONS.md) 已确认全游戏及后续实验的基础格距固定为 `p = 0.1` 米。每格为 10 × 10 × 10 厘米的正方体，体积 0.001 立方米。局部网格可以平移、旋转，不能缩放格距。材料只决定颜色、密度、强度、连接和断裂等属性，不决定体素尺寸。

- **生成与破坏**：砖、木板、玻璃、钢筋和混凝土都按同一网格生成。整砖可按组脱落，木板可顺纹劈裂，但分组不改变基础单位。分裂、脱离、再次破坏和读档均沿用原格距。
- **细节与优化**：小于一格的砖缝、薄片和钢筋细节可用表面表现或连接属性描述，不得给某种材料另设更细或更粗的破坏网格。渲染合批和碰撞近似不得改变体素归属或计量单位。
- **迁移**时保持物体的米制外形和连接间距，按 10 厘米重新生成占格。20 厘米仅保留为历史实验记录。性能优化可合并碰撞体和绘制批次，不能改动基础格距。

### VoxelShape

每个可破坏对象使用一个局部坐标系。局部网格的原点和朝向归 Body 管理，体素内容只记录材料和是否存在。

```ts
type VoxelCell = {
  material: MaterialId;
  color: number;
};

type VoxelShape = {
  id: string;
  bodyId: string;
  // 格距来自全局配置，不允许 Shape 单独指定。
  origin: Vector3;
  size: [number, number, number];
  cells: SparseVoxelGrid<VoxelCell>;
  joints: string[];
  protected?: boolean;
};
```

网格应按局部块存储。空区域不能用一个巨大稠密数组填满。每个块维护存在体素数量和包围盒，以便删除体素后快速缩小射线和碰撞查询范围。体素间的连接采用六邻接，也就是正负 x、y、z 六个面。

### Body

```ts
type DestructionBody = {
  id: string;
  mode: 'static' | 'dynamic';
  shapes: string[];
  transform: Transform;
  linearVelocity: Vector3;
  angularVelocity: Vector3;
  mass: number;
  inertia: Matrix3;
};
```

一个 Body 可以携带多个 Shape。Shape 分裂后，最大连通分量可以继续使用原 Body，其余分量创建新 Body 或转入已有的动态 Body。这里的“最大”只是一种工程选择，原作公开资料没有要求必须保留最大分量。

### 静态锚点

原作流程需要知道 Shape 是否仍属于静态世界。项目的第一版只引入一个静态锚点规则。

- 地面和不可破坏基础属于静态 Body。
- 与静态 Body 保持连接的 Shape 继续属于 static Body。
- 删除体素后，如果某个 Shape 不再与静态锚点连通，就转成 dynamic Body。
- dynamic Body 内部的不同 Shape 仍可通过后续切削继续分裂。
- 不计算建筑总重量，不计算支柱分担比例，不计算重心倾覆力矩。

这条规则描述的是连通性锚定，不是工程意义上的支撑或承重。

## 破坏时序

### 1. 取得命中

沿玩家、工具或爆炸射线查询 Shape 的局部网格。查询结果至少包含 Shape、体素坐标、世界接触点、工具方向和工具作用半径。

当前项目的 `target.ts` 已经负责遮挡和首个落点，第一阶段可以保留目标选择，只替换落点后的盒切削。

### 2. 删除体素

切削操作以局部体素坐标为中心。工具可以是点、球、盒或方向性切口。每个待删除体素先通过材料规则过滤，再写入网格的空值。

```text
for cell in affectedCells(hit, tool):
    if cell.exists && tool.canDamage(cell.material):
        cell = empty
```

材料规则用于决定工具能否删除体素和删除范围，不用于决定楼体是否失稳。`MakeHole` 公开 API 使用软、中、硬三档半径。项目可以先用这三档映射现有的玻璃、木材、砖、混凝土和金属，具体数值放入配置。

### 3. 重查连通分量

对发生改变的 Shape 做六邻接 flood fill。

```text
components = floodFill6(shape.remainingCells)
```

边和角接触不连接。为了避免每次命中扫描整个大楼，第一版可以先扫描受影响 Shape 的局部包围盒。局部扫描的正确性必须通过跨区洞口和细连接点测试，之后再加入块级增量算法。

### 4. 处理分裂

每个连通分量保留原体素数据、材质、局部坐标和纹理索引。分量的世界变换由原 Body 继承。新动态 Body 的初始速度要从原 Body 的质心速度和角速度计算，不能凭空给墙片一个与画面无关的外抛速度。

```text
oldBody = shape.body
components = split(shape)

keep = chooseComponentForOldBody(components)
replaceShape(oldBody, keep)

for component in components - keep:
    newBody = createBody(dynamic, inheritMotion(oldBody, component))
    attachShape(newBody, component)
```

如果原 Shape 所在 Body 是 static，则先判断每个分量是否仍与静态锚点连通。脱离分量才创建 dynamic Body。只是在同一个静态 Shape 内出现了洞，并不代表所有剩余体素都进入动态物理。

### 5. 处理关节和附件

Shape 的门、窗、灯具、绳索和机械关节不能继续指向已删除的 Shape。Shape 分裂后，项目要按接触分量重挂关节。

- 关节两端仍在同一分量时保留原关节。
- 只有一端还存在时删除或禁用关节。
- 两端分到不同 Body 时更新两端 Body 和 Shape 引用。
- 不能由一个仍存在的装饰件把已脱离的主体重新固定到静态世界。

这部分是对象层级管理，不是建筑承重计算。

### 6. 进入刚体物理

动态 Body 进入 Rapier。碰撞、重力、旋转和休眠由现有物理循环负责。刚体运动本身不再调用 `failure()`、`recoil()` 或墙体开间分裂。

### 7. 碰撞后继续破坏

物理系统报告有效接触后，项目可以根据材料和碰撞事件生成第二次体素切削。具体阈值是项目参数，不能声称来自 Teardown。每次二次切削仍然走同一条“删除体素、重查连通、拆 Body”的流程，不另写一套结构坍塌规则。

#### 金属梁的分段弯折实验

[M5 独立试件](../milestones/V2.14.md#金属梁弯折)验证不删格的塑性变形。屈服后，两段局部网格绕支点上方的共用格边旋转，两个盒碰撞体跟随转动，同属一个刚体。外侧连接表皮仅用于显示，不计作体素或额外碰撞体。达到断裂条件后移除表皮，切断跨断面的连接，按六面连通分组。两段继承转轴的平动和各自绕轴的速度，分别参与碰撞。该规则仅用于独立金属梁，尚未应用于混合材料或楼体配筋。

## 材料和工具的第一版映射

官方 `MakeHole` 的材质类别可作为基础分类。

| 类别 | 原作 API 示例 | 项目第一版 |
| --- | --- | --- |
| 软 | 玻璃、植物、泥土、木材、灰泥、塑料 | 玻璃、木材、织物、薄装饰 |
| 中 | 混凝土、砖、弱金属 | 砖、混凝土、普通金属 |
| 硬 | 硬金属、硬砌体 | 承重混凝土表皮、硬金属 |
| 不可破坏 | 官方指南列举重金属和岩石等 | 仅用于基础和明确保护物 |

第一版应先验证“同一工具的破坏范围随材料档位变化”。材料密度仍可用于物理质量。材料密度不能回流到楼体失稳判断。

## 当前代码映射

| 当前模块 | Teardown 基线中的处理 |
| --- | --- |
| `src/game/gameplay/target.ts` | 保留遮挡和首个命中查询，结果改为局部体素命中 |
| `src/game/destruction/fracture.ts` | 保留工具切削形状的入口，删除后端改写为体素网格操作 |
| `src/game/destruction/connectivity.ts` | 现有盒连通只能作为过渡。实现在这里增加六邻接体素分量查询 |
| `src/game/engine/voxelize.ts` | 作为 Shape 初始网格生成入口，生成物要保留材质索引和局部坐标 |
| `src/game/destruction/assemblies.ts` | 不再以整栋地基路径作为默认失稳条件，改为静态 Body 和 Shape 锚点关系 |
| `src/game/destruction/collapse.ts` | 保留命中、存档和物理调度骨架，默认路径改为切削后分裂和脱离 |
| `src/game/destruction/buckling.ts` | Teardown 基线不调用 `failure`、`recoil`、`fractureFrame` 和墙体开间规则 |
| `src/game/physics/rubble.ts` | 保留 Rapier 刚体、接触和休眠。`cleave` 的轴向盒分裂要替换为体素连通分量分裂 |
| `src/game/physics/grounding.ts` | 可保留为动态残骸接地和休眠判断，不能把它扩展成建筑承重判定 |
| `src/game/persistence/snapshot.ts` | 存档从“切口加盒余料”逐步转成 Shape 体素变更、Body 变换和关节归属 |
| `src/game/destruction/structure.ts` | 保留材料和可破坏类别，暂停把角色映射为承重关系 |

为了能逐步迁移，`Part` 可以在第一阶段继续作为显示和资产索引。动态破坏的唯一几何真相必须变成 VoxelShape，不能让 `Part` 盒列表和体素网格各自继续变化。

## 实现阶段和验收

NYC-039 之后，先在六层样楼实验中完成 P1 物理求解优化、P2 碎块碰撞优化及 P3 多线程与实时模拟。P3 使用实际物理步进验证输入响应和渲染，离线回放只作效果对照。随后按 T0 至 T6 验证正式试玩，再进入 NYC-040。依赖、状态和验证证据统一维护在 [V2.14 任务表](../milestones/V2.14.md#任务表)。

### T0 规则隔离

- 新增 Teardown 模式开关，默认实验场景使用它。
- 旧承重路径不在新模式调用。
- 记录每次 Shape 删除前后的体素数、分量数、Body 数和静态脱离结果。

### T1 局部体素网格

- 按 D-12 用同一几何轮换玻璃、木材、砖、混凝土和金属，核对格距、占格坐标和格数不变。混合材料分裂、重建、读档后逐格核对，禁止按材质重采样。

- 选一栋六层楼，把外墙、楼板和室内可破坏表面转成局部网格。
- 命中、材质、显示、碰撞使用同一份体素内容。
- 通过读档和重建验证体素编号稳定。

### T2 连通性分裂

- 打穿一条墙体通道，只有断开的部分进入新分量。
- 只接触棱和点的两块必须分离。
- 只剩一个体素连接点时仍保持静态连接。
- 删除最后一个连接点后整块转为 dynamic Body。

### T3 自由刚体

- 脱离部分继承原 Body 的运动状态并受重力影响。
- 动态分量可以旋转、堆叠、挡路和再次被命中。
- 动态分量落地不因“建筑还剩多少重量”自动碎裂。

### T4 碰撞连锁

- 只在有效碰撞事件上生成材料切削请求。
- 新切削再次经过 T2 的连通性分裂。
- 没有结构刚体总数上限参与正确性判断。性能预算单独记录并在超限时进入降级策略。

### T5 存档和恢复

- 保存每个 Shape 的体素修改、Body 变换、线速度、角速度、Shape 到 Body 的归属和关节状态。
- 读档后重复命中同一体素得到相同结果。
- 重建清除接触缓存、临时 Body 和待处理切削，保留体素损伤。

### T6 扩大到 20 栋

- 先验证单栋，再验证邻楼互不串联。
- 同时倒塌的楼仍只按体素锚定和刚体碰撞处理。
- 完成性能基准后，才决定是否需要块级并行、远距离休眠或碎片合并。

## 明确暂停的计算

Teardown 基线完成前，实验模式暂停以下逻辑。

- `buildingLoads` 的上部重量和剩余体积计算。
- `buckling.ts` 的承载能力、重心、力臂和 16 个方向反力。
- 墙体和柱子的 60% / 40% 承载分担。
- 整楼失稳时的 `sway`、侧向外抛和屈曲初速度。
- 按开间预先切分外墙和楼板。
- 以建筑整体失稳作为室内附件脱落的前置条件。

这些功能保留作对照，先从实验模式的调用链移出。完成 T0 至 T6 并由用户确认六层样楼对照录像后，再讨论是否接入承重计算。

## 当前项目和 Teardown 的边界

项目仍需要保留纽约建筑外观、室内通路、收益、编号和存档隔离。这些是项目自己的需求，不是 Teardown 原作机制。Teardown 基线只规定破坏发生后的几何、连接和刚体状态如何变化。

首个开发验收不追求工程结构合理性，验收问题改为四个简单问题。

1. 玩家删除的是实际命中的体素吗。
2. 面连接是否是唯一的粘连条件。
3. 断开部分是否独立成为动态刚体。
4. 动态刚体的后续碰撞是否能再次改变体素并重复上述流程。
