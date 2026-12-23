# NYC-012 从源表到外观档案

[档案 v1](../../data/nyc/archive.json) 对应独立布局 `orchard20-1`。20 栋由[登记表](../../data/nyc/sites.json)的稳定实楼号查 OTI 分片、BIN、HPD 门牌和层数。轮廓仍读原快照，[生产脚本](../../scripts/nyc/archive.mjs)每次重投官方要素核对环和楼高。四个角楼各有两面，共 24 面。未使用手工 120 号替换。

| 字段 | 证据与版本 | 缺失处理 |
| --- | --- | --- |
| 实楼号、朝向和原环边 | [登记](sites.md)、[几何](geometry.md) | 环、高度或版本改变时停止生成并复核 |
| 年份、层数、门牌 | [逐楼关联](attributes.md) | 法定层数与地块冲突留低置信 |
| 主墙 sRGB | [冻结取色](colors.md) | 有同图参考且在容差内为中，超差或无参考为低。4 面缺失 |
| 主材 | [材料表](materials.md) | 7 面未辨清，饰面保留在说明 |
| 逐层窗列、门、铺、梯 | [特征表](features.md) | 保留局部缺层、整项未知和观察依据。照片推断只记低置信 |
| 人工修正 | [单独修正表](../../data/nyc/corrections.json) | 初版无人工输入，不把助手判断当人工 |

每个来源的 ref 从项目根目录解析，照片代号对应[作者、日期、版本和使用条件](coverage.md)。源表给定的楼高经换算仍为来源字段。照片代号、遮挡和未匹配项也可按分片原键与面号查各证据表。运行时的模板不写回观测。标注与实测的界限见[档案约定](../BUILDING-RECORD.md)。

## 复算与修正

运行 `node scripts/nyc/generate.mjs` 只写 `checks/nyc/archive.json`。运行 `node --test tests/nyc-archive.test.mjs` 进行两次独立生成、发行文件比对与合成修正回归。文件统一 UTF-8、LF。无需联网或读取原照片。

修正表在 scene 下存 changes 数组。每项给出 building、face、field、expected、value、confidence、ref、reason。field 仅接受 color、material、rows、doors、shops、escape，expected 必须等于原始观测值，ref 填复核依据，reason 填原因。撤回不可靠观测时 value 为 null 且 confidence 为 none。其余置信度为 low、medium 或 high。原始证据保留在 previous。拒绝错楼、重复、错层、原值不符或缺依据的输入。试编外部修正可在生成命令后附完整修正表路径，绝不覆盖源表。合入前复查对游戏布局和旧档的影响，必要时按约定升级场景版本。
