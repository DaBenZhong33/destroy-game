# 纽约街角：UE 5.6 工程

**历史归档，已停止开发。** 当前主线与运行方式见 [根目录说明](../README.md)，无需安装虚幻引擎。以下是旧 Windows x64 源工程的历史配置记录，未完成首次编译和实机验证。

## 首次配置

1. 双击 [Setup.cmd](Setup.cmd)，输入 `1`，在系统确认后安装 Epic Games Launcher。登录后进入「虚幻引擎 → 库 → 引擎版本」，选择 **5.6.x**，建议安装到 D 盘。无需额外的移动平台包、示例、调试符号。参考 [Epic 官方安装说明](https://dev.epicgames.com/documentation/zh-cn/unreal-engine/install-unreal-engine)。
2. 再次打开 [Setup.cmd](Setup.cmd)，输入 `2`。微软构建工具安装器会预选 VS 2022 的 C++ 工作负载、MSVC v143 x64/x86 和 Windows 11 SDK 22621。核对选择后确认安装。已安装相应组件则跳过。脚本只打开有可验证签名的本地安装包，不会替你接受协议。
3. 打开 [Run.cmd](Run.cmd) 检查依赖，编译 `CitySandboxEditor`，然后使用 DX11、1280 × 720 窗口启动。首次构建需要编译着色器。直接打开 [CitySandbox.uproject](CitySandbox.uproject) 时，进入编辑器要点「播放」才会生成场景。

本机安装包保存在 Installers，未纳入版本控制。在其他机器上可从 [Epic](https://www.unrealengine.com/download) 和 [微软](https://aka.ms/vs/17/release/vs_BuildTools.exe) 获取。

## 验证与操作

在本目录用 PowerShell 运行：

```powershell
.\Run.cmd -CheckOnly
.\Run.cmd -SmokeTest
.\Run.cmd
```

第二条会在编译后以无渲染模式启动测试，验证橱窗两次击碎、裂纹与碎片状态、隔墙上下开洞和碰撞恢复。报告在 `Saved/Logs/CitySmoke.log`。该测试不代替画质、帧率与手感检查。自定义安装位置可添加 `-EngineRoot "D:\Epic Games\UE_5.6"`。

操作：WASD 移动，Shift 奔跑，空格跳，鼠标转向，数字 1 至 3 或滚轮换工具，左键使用或抓取，松开放下，Home 返回街口，R 恢复街区，P 暂停。

## 数据与范围

- 游戏启动时由 `CityGameMode` 在引擎空地图上生成街区。编辑器未播放时没有预摆放的楼体。静态背景、地面以及楼外远景不参与破坏。
- `Content/City/Block.json` 定义几何、分组和碰撞。街景使用原型的构件布局，材质当前以颜色为主，尚未迁移全部玻璃透明、砖墙纹理和音效。不是实测的纽约全城地图。
- `Content/City/Materials.json` 决定六种材质的硬度、碎块数和尺寸。当前先做预分块与局部裂纹，物理作用于碎块和抓取物，没有整栋结构坍塌模拟。
- 仅在重新导入旧原型时，从仓库根目录执行 `node UE5/Tools/export-block.mjs`，会覆盖两份 JSON。追加 `--check` 仅校验，不写文件。
