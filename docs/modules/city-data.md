# SYS-04 地理数据与 SYS-05 外观识别

[实楼档案 v1](../BUILDING-RECORD.md)区分实楼、源分片、立面、游戏部件和布局版本，离线校验入口为 [contract.mjs](../../scripts/nyc/contract.mjs)。

[导入脚本](../../scripts/import-city.mjs)查询中心线、建筑、人行道和路缘。以 Orchard 与 Rivington 路口为原点，投影到米制 x/z 平面并旋转到街轴，楼高从英尺换算为米。只在明确更新快照时执行，会联网并写回 [orchard.json](../../src/game/city/orchard.json)。

[City](../../src/game/city/types.ts) 交给 SYS-06、09。当前快照边长 200 米，含 121 条建筑记录，并非 121 栋完整实楼。导入会裁剪边缘、给分片加后缀，缺失有效楼高时抛错。现有编号不是跨版实体关联的保证。回归见[城市测试](../../tests/city.test.mjs)。

[来源清单](../NYC-SOURCES.md)记录 OTI 的楼高定义和地块关联。保留物理地块与计费地块的区别，PLUTO 的层数只描述地块内最高楼。外观识别尚未实现。[V2.9](../milestones/V2.9.md) 按建筑、立面和采集时间核查影像，区分主墙、店面与屋顶。照片和许可未核实时不得把推断写成实测。
