# 室内实验：对话 B

本页记录基于 V2.11 的独立预研，不是 [V2.14](../milestones/V2.14.md) 正式验收。不导入游戏主循环，不改场景、物理、输入、存档或共享预览。

## 原创家具

[目录与实例化](../../src/game/interior/furniture.ts)使用毫米设计、米制输出。14 款共 138 个带颜色和材料的轴对齐盒，包括床、沙发、桌椅、衣柜、厨卫电器与洁具、陈列架、收银台、电脑工位和文件柜。尺寸按日常使用尺度设计，不是对楼内物品的量测。

```js
import {catalog, instantiate} from './src/game/interior/furniture.ts'
const item = instantiate('desk', 'lab/b1/2/study/desk', 3, 3.78, 5, 1)
console.log(catalog.desk.name, item.bounds, item.access, item.parts)
```

传入目录键、实例编号、中心 x、落地 y、中心 z 和朝向（0 至 3 依次为 +z、+x、-z、-x）。目录局部原点在底面中心。实例 `parts` 的分件编号由实例编号和部件名组成；按项目 `Part` 的材质、中心和尺寸即可渲染并取分件碰撞盒，无承重角色。`bounds` 是摆放占地而非整件实心碰撞；正前方 `access` 净深 0.8 或 0.9 米，可共用但不可放实体。未验证运行时碰撞与破坏。

专项：`node --test tests/interior-furniture.test.mjs`。覆盖编号复现、各朝向外接盒、分件接触与重叠、实例隔离和非法输入。
