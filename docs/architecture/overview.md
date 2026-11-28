# 毛茸茸 v0.3 架构总览

v0.3 的定位：**架构升级版**——从单一猫咪应用升级为通用桌面宠物运行平台。
仍然只运行一只宠物；多宠物管理、社区分发、第三方插件留给 v0.4+。

## 三原则

1. **渐进式重构**：复用现有猫咪代码，不推翻已实现的功能。
2. **先抽象、后扩展**：只建立通用 Pet Runtime，不提前做插件市场。
3. **为未来留接口，不过度设计**：支撑 v0.4 宠物包系统，但不实现它。

## 系统分层

```
Electron 主进程                          宠物渲染进程
├─ main.js（入口/装配）                  ├─ renderer.js（薄入口）
├─ src/main/input-manager.js            ├─ src/renderer/core/pet-host.js
│   键盘钩子+光标轮询 → 标准事件         │   设置收口、事件分发、宠物装载/切换
├─ src/main/event-bus.js                ├─ src/renderer/core/pet-runtime.js
├─ src/main/pet-package-manager.js      │   生命周期状态机 + 事件分发
│   扫描/校验 pets/，记住激活宠物        ├─ src/renderer/core/animation-scheduler.js
├─ src/main/channels.js（IPC 通道表）    │   统一 rAF 调度，隐藏时停帧
└─ src/shared/pet-schema.js             ├─ src/renderer/adapters/cat/  官方猫咪
    Manifest v1 校验器                   └─ src/renderer/adapters/corgi/ 柯基（验证用）
```

关键设计：

- **主进程负责系统能力，渲染进程负责宠物表现**。主进程不碰 SVG；
  渲染进程不碰文件系统和全局钩子。两者只通过受限 IPC 通信。
- **通用 Runtime + 宠物专属 Adapter**。猫咪的数学插值动画不重写成 JSON，
  原样留在 CatAdapter 里；Runtime 只管生命周期、事件、调度。
- **pets/ 与 adapters/ 分离**。`pets/official/*/manifest.json` 是资源与描述，
  `adapters/` 是程序理解宠物的能力。橘猫黑猫可共用 Cat Adapter，
  柯基用 Corgi Adapter——不为每只宠物写一套运行时。

## v0.3 明确不做

- 多宠物同时运行（一次一只，切换走托盘菜单）
- `.mrpet` 解压安装、第三方宠物包加载
- 插件系统、宠物包执行任何 JS
- 前端框架引入（保持原生 JS + SVG）

## ADR（架构决策记录）

| 决策 | v0.3 采用方案 |
| --- | --- |
| 前端技术 | 原生 JavaScript，无框架 |
| 宠物运行方式 | 一个运行时实例 |
| 宠物外观 | SVG（index.html 内置两块画布） |
| 动画执行 | 通用调度（AnimationScheduler）+ 专属 Adapter |
| 宠物描述 | JSON Manifest v1（src/shared/pet-schema.js 校验） |
| 宠物包执行代码 | 不允许 |
| 事件通信 | 标准化 Event Bus（见 event-system.md） |
| 系统通信 | 受限 IPC（通道集中定义于 src/main/channels.js） |
| 数据存储 | 本地文件（cat-settings.json 不变；新增 platform/installed-pets.json） |
| package name | 保持 `desktop-cat` 不变，保住用户数据目录 |
| 联网要求 | 平台核心能力完全离线 |
