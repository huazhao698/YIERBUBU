# 第三方许可与开源致谢

本项目整体按 **GNU General Public License v3.0（GPL-3.0）** 分发，完整文本见项目根 `LICENSE`。

## RedIce007/YIERBUBU

- 项目地址：https://github.com/RedIce007/YIERBUBU
- 使用方式：`redice_web/vendor/redice/src/` 移植并改编其 TypeScript 源码（Canvas 2D 角色、键盘、鼠标、椅子部件、场景绘制、耳机配饰、叠叠乐、听歌律动、渲染节奏、v1.37.0 的 `cola.ts` 与 `cookie.ts` 喝可乐/吃饼干动作，以及 v1.37.1 的 `characterSwitch.ts` 与 `switchPoses.ts` 换班交接动作），由 `redice_web/src/main.ts` 做状态桥适配（对 `headphoneState.ts`、`headStack.ts`、`bearScene.ts` 等文件有面向本 fork 签名的修改）；`redice_tauri/src/input.rs` 改编其 Tauri Raw Input 模块，并按上游 `f5cd1cb` 补入锁屏 / 切桌面 / 睡眠输入复位逻辑（`Win32_System_Power`、`Win32_System_RemoteDesktop`）。
- v1.37.0 移植来源：上游 `RedIce007/YIERBUBU` commit `7648873`（喝可乐 `src/cola.ts`）与 `48cefa3`（吃饼干 `src/cookie.ts`）；同步改编 `drawUtils.ts`（圆角矩形）、`drumstick.ts`（导出咀嚼姿态/碎屑绘制供饼干复用）、`idleActions.ts` 与 `bearScene.ts` 的动作分支。`redice_web/vendor/redice/src/cola.ts`、`cookie.ts` 保留原文件，未删改版权头。
- v1.37.1 移植来源：上游 `RedIce007/YIERBUBU` commit `48cefa3`（换班交接 `src/characterSwitch.ts`、`src/switchPoses.ts` 姿态序列，配套 `drawUtils.ts` 的 `poseSequence` 缓存）；`redice_web/vendor/redice/src/characterSwitch.ts`、`switchPoses.ts` 保留原文件，未删改版权头；`main.ts` 中的选角状态机、待机调度与摸鱼收竿退出为本 fork 适配实现。
- 本地热修补移植：上游 `RedIce007/YIERBUBU` commit `753a7f8`（`src/restReminder.ts` 可配置久坐休息提醒，`redice_web/vendor/redice/src/restReminder.ts` 原样保留版权头），由 `main.ts` 接入提醒状态机与按钮交互，`stagePrefs.ts` / `petUi.ts` / `index.html` 补配置与设置项。
- 许可：MIT License，与 GPL-3.0 兼容。角色形象版权归原作者 RedIce007 所有；本项目仅在 MIT 许可范围内使用其代码与矢量绘制，商业分发前请自行确认角色形象授权。

```text
MIT License
Copyright (c) 2026 RedIce007

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Tauri 2 / WebView2（默认小壳）

- 使用方式：`redice_tauri` 使用 Tauri 2.12.7 构建透明置顶舞台，`WebView2Loader.dll` 随程序分发；渲染依赖系统已安装的 Microsoft Edge WebView2 Runtime（Win10 22H2 / Win11 通常自带，缺失时需安装）。
- 许可：Tauri 及其 Rust 依赖为 MIT / Apache-2.0 双许可；WebView2 Runtime 由 Microsoft 按其分发条款提供，本项目不修改、不重打包其二进制。

## Electron / Chromium（可选回退运行时）

- 使用方式：仅当 Tauri 小壳缺失时，才回退到 `redice_runtime_win64.zip` 内的 Electron 45.7.0 运行时；该包不进入主 EXE。运行时包内保留 `LICENSE` 与 `LICENSES.chromium.html` 原文。
- 许可：Electron 为 MIT；Chromium 及其依赖按其各自开源许可分发，详见运行时包内 `LICENSES.chromium.html`。

## bubuyier520/yierbubu-releases

- 项目地址：https://github.com/bubuyier520/yierbubu-releases
- 使用方式：仅参考 Windows 安装包与分发说明的组织方式；该仓库不含源码，本项目未复制其安装包或资源。

## ChloeeAnn/particle-spider-lily（v1.47.0 · 彼岸花开）

- 项目地址：https://github.com/ChloeeAnn/particle-spider-lily
- 使用方式：`redice_web/public/fx/lily.html` 改编自其单文件 Canvas 2D 粒子彼岸花页面，仅隐藏控制面板、调整初始生长进度与画面缩放以适配独立画境窗口；许可证副本随包放在 `redice_web/public/fx/lily.LICENSE.txt`。
- 许可：MIT License，Copyright (c) 2026 XiaoMa Ann。

## idsmile812-design/particle-christmas-tree（v1.47.0 · 星愿圣诞树）

- 项目地址：https://github.com/idsmile812-design/particle-christmas-tree
- 使用方式：`redice_web/public/fx/tree/` 内置 LumièreTree 3D 粒子圣诞树工坊，新增 `embed.css` 并在 `index.html` 引入以隐藏界面控件，由独立画境窗口以樱花粉金主题展示；仓库 `LICENSE` 与 `README.md` 原样保留在该目录。
- 许可：MIT License，Copyright (c) 2026 LumièreTree Contributors。

## Three.js 0.180.0（v1.47.0 · 代码画境渲染）

- 项目地址：https://github.com/mrdoob/three.js
- 使用方式：`redice_web` 引入 `three`、`EffectComposer`、`RenderPass`、`UnrealBloomPass`、`OutputPass` 用于心海流光、怦然心动、蓝玫瑰、粉黛花束、星轨原子、樱花星雨、星河焰火七款原创 WebGL 场景。
- 许可：MIT License，Copyright © 2010-2025 three.js authors。

## Python 运行时依赖（v1.55.0 补全）

以下依赖随 YB 测试版 EXE 打包或由源码环境直接调用；版本以本机打包环境实测元数据为准。

- **numpy 2.5.3**：BSD-3-Clause，Copyright (c) 2005-2025, NumPy Developers。用于听歌节拍 FFT、矢量姿态与粒子计算。
- **Pillow 12.3.0**：HPND License（Historical Permission Notice and Disclaimer），Copyright (c) 2010-2025 by Jeffrey A. Clark and contributors。用于头像、托盘图标与经典画布位图绘制。
- **soundcard 0.4.6**：BSD-3-Clause，Copyright (c) 2016 Bastian Bechtold。用于 v1.53.0 听歌律动的 WASAPI 系统回环采集。
- **winsdk 1.0.0b10**：MIT License，Copyright (c) 2018-2025 PyWinRT contributors。用于读取系统媒体会话（听歌桥）。
- **yt-dlp 2026.11.23**：Unlicense（公有领域奉献），Copyright (c) 2006-2025 yt-dlp contributors。用于点歌/视频链接解析。
- **PyInstaller 6.22.2**：GPL-2.0-or-later，附带“打包其他程序不受 GPL 传染”的特别例外条款（见其 `COPYING.txt`）；仅作为构建期打包工具，不改变本项目整体 GPL-3.0 许可。
