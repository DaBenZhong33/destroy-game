# SYS-03 渲染与 SYS-12 性能

眼高在移动后按 60 Hz 固定步更新，夹取和落锤取当步视点，最终渲染复用末步眼高。检查模式 `preview.strikeOffset()` 在落锤当步绘制后返回命中位置距画面中心的 CSS 像素距离。比较之前必须确认当前步确实落锤，不能用击穿后的新目标代替。

[初始化](../../src/game/rendering/renderer.ts)优先 WebGPU，兼容 WebGL 2。[投影同步](../../src/game/rendering/changes.ts)连接世界变化和场景，[碎屑](../../src/game/effects/voxels.ts)是临时效果。启动参数 `#webgl` 强制兼容后端，`#low` 使用低画质。

[转向输入](../../src/game/ui/controls.ts)中，鼠标锁定和拖动的水平灵敏度均为 0.0022 弧度/像素，触摸为 0.005，俯仰取各自水平灵敏度的 75%。切换锁定、松手或取消后结束拖动。撞击震动作用于[手持工具](../../src/game/rendering/tools.ts)，不再单独偏转主相机，画面中心与瞄准射线保持一致。

未锁定的左键只负责锁定或拖看，F 可独立使用。解锁、失焦、页面隐藏及对话框开关清理输入，恢复后不接受旧按键的重复事件。锁定前后隔离坐标来源，键盘补步只用该步时间前已按下的键。不限幅鼠标甩动。检查模式 `preview.look` 在内存保留最近最多 512 条状态和转向记录，含输入源、原始位移、角度变化、步号与帧间隔。用[视角专项](../../scripts/check-look.mjs)检查。

验证桌面与竖屏、初始与破坏后画面、背面遮挡和重建。入口：[预览](../../scripts/check-preview.mjs)、[后端回退](../../scripts/check-fallback.mjs)。性能用 `npm.cmd run benchmark`，按[验收矩阵](../../TESTING.md)逐轮判断，短测不替代全测。浏览器堆峰不等于显存或进程总占用。

[基准脚本](../../scripts/bench-preview.mjs)默认测原街角。`npm.cmd run benchmark -- --sample` 测 [20 栋实楼](../nyc/performance.md)，核查布局及实楼数，还要求两个破坏场景的后半程有新的实楼部件受损。报告按场景分开，记录预览 SHA-256、实际后端、机型标识、各轮耗时及受损面。与其他浏览器用例串行运行。
