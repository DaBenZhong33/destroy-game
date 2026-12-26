# SYS-04 地理数据与 SYS-05 外观识别

[实楼档案 v1](../BUILDING-RECORD.md)区分实楼、源分片、立面、游戏部件和布局版本，离线校验入口为 [contract.mjs](../../scripts/nyc/contract.mjs)。[生成与独立修正](../nyc/archive.md)联查[主材](../nyc/materials.md)及[窗列与外梯](../nyc/features.md)，按实楼与面号写出[样本档案](../../data/nyc/archive.json)。

[导入脚本](../../scripts/import-city.mjs)查询中心线、建筑、人行道和路缘。以 Orchard 与 Rivington 路口为原点，投影到米制 x/z 平面并旋转到街轴，楼高从英尺换算为米。只在明确更新快照时执行，会联网并写回 [orchard.json](../../src/game/city/orchard.json)。

[City](../../src/game/city/types.ts) 交给 SYS-06、09。当前快照边长 200 米，含 121 条建筑记录，并非 121 栋完整实楼。导入会裁剪边缘、给分片加后缀，缺失有效楼高时抛错。现有编号不是跨版实体关联的保证。回归见[城市测试](../../tests/city.test.mjs)。

[来源清单](../NYC-SOURCES.md)记录 OTI 的楼高定义和地块关联。保留物理地块与计费地块的区别，PLUTO 的层数只描述地块内最高楼。[固定样本](../nyc/sites.md)经[投影核对](../nyc/geometry.md)和[属性关联](../nyc/attributes.md)，与原试玩快照分开保管。

[V2.9](../milestones/V2.9.md) 对[授权照片](../nyc/coverage.md)使用估计机位和[首墙匹配](../nyc/matching.md)，按[冻结方案](../nyc/protocol.md)逐面扣除遮挡并[提取中位色](../nyc/colors.md)。已提交统计与选区，可离线测试。重算像素须另取照片，参见覆盖表。用户已批准[本批视觉结果](../nyc/acceptance.md)。选区及机位含助手目视判断，不作为独立人工标注。

[逐栋对照](../nyc/acceptance.md)用[对照脚本](../../scripts/nyc/comparison.mjs)关联冻结主图、源高、分面布局和[助手观察](../../data/nyc/review.json)。[截图](../../scripts/nyc/capture.mjs)与[本地复核页](../../scripts/nyc/review.mjs)分开生成，原图缺失时仍可用原页链接。[复算成本](../nyc/cost.md)另需已核验的照片缓存。对照记录不进入游戏档案。
