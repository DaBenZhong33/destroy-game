# SYS-06 建筑与 SYS-07 室内

[街区替换](../../src/game/city/district.ts)把快照中高 16.776 米的 719052 替换为高 7.75 米的 120 号样板，连轮廓也改变了。不要把样板当成实测结果，或为恢复实楼直接删掉回归场景。

[立面](../../src/game/city/facades.ts)读轮廓和高度，普通楼由编号选砖色，样板用固定色。[样板房间](../../src/game/world/apartment.ts)、[外壳](../../src/game/world/shell.ts)及[窗户](../../src/game/world/windows.ts)共同提供部件。其他楼没有完整室内，高层显示不代表可拆。

接入实楼时分离源轮廓、外观档案和游戏部件编号。门窗开口与内墙、楼板必须对齐，回归查[公寓](../../tests/apartment.test.mjs)、[立面](../../tests/frontage.test.mjs)、[窗户](../../tests/windows.test.mjs)及街道实机位测试。
