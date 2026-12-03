# 毛茸茸架构总览（v0.6.0）

v0.3 定的是分层：**主进程管系统能力，渲染进程管宠物表现**，一个通用 Pet Runtime +
宠物专属 Adapter。v0.4–v0.5 在这个骨架上长大（多只官方宠物、`.mrpet` 安装、行为数据化）。
v0.6.0 加的是**声明式宠物**：外观 SVG + 动画 JSON + 行为状态机全在包里，由一个通用适配器
`declarative-svg` 数据驱动，第三方作者不再需要写代码。

仍然只运行一只宠物；多宠物同屏、在线市场、Live2D/Spine 依旧不做。

## 三原则

1. **渐进式重构**：复用现有猫咪代码，不推翻已实现的功能。
2. **先抽象、后扩展**：通用 Runtime 只长机制，不提前做插件市场。
3. **内容与代码分离**：宠物包只有数据，能执行代码的永远只有平台自带适配器。

## 系统分层

```
Electron 主进程                          宠物渲染进程
├─ main.js（入口/装配）                  ├─ renderer.js（薄入口）
├─ src/main/input-manager.js            ├─ src/renderer/core/pet-host.js
│   键盘钩子+光标轮询 → 标准事件         │   设置收口、事件分发、宠物装载/切换
├─ src/main/event-bus.js                ├─ src/renderer/core/pet-runtime.js
├─ src/main/pet-package-manager.js      │   生命周期状态机 + 事件分发
│   扫描/校验 pets/，安装期体检         ├─ src/renderer/core/animation-scheduler.js
│   读取外观/动画/行为/预览             │   统一 rAF 调度，隐藏时停帧
├─ src/main/channels.js（IPC 通道表）    ├─ src/renderer/adapters/cat/      官方猫
└─ src/shared/pet-schema.js             ├─ src/renderer/adapters/corgi/    柯基
    Manifest v1/v2/v3 校验与迁移         └─ src/renderer/adapters/declarative/ 第三方声明式
                                            svg-sanitizer / svg-scene /
                                            animation-engine / behavior-engine
```

关键设计：

- **主进程负责系统能力，渲染进程负责宠物表现**。主进程不碰 SVG（只读文本、粗筛、下发）；
  渲染进程不碰文件系统和全局钩子。两者只通过受限 IPC 通信。
- **通用 Runtime + 宠物专属 Adapter**。猫咪的数学插值动画不重写成 JSON，
  原样留在 CatAdapter 里；Runtime 只管生命周期、事件、调度。
  第三方包则相反：动画与行为都是数据，由 `declarative-svg` 统一解释。
- **pets/ 与 adapters/ 分离**。`pets/official/*/manifest.json` 是资源与描述，
  `adapters/` 是程序理解宠物的能力。橘猫黑猫可共用 Cat Adapter，
  柯基用 Corgi Adapter——不为每只宠物写一套运行时。
- **安装期是唯一闸门**。`.mrpet` 解到临时目录先过 manifest、再看声明式资源，
  全通过才 rename 进 `pets/<id>`；坏包不落盘，也影响不到已装的同 id 旧包。

## v0.6.0 明确不做

- 多宠物同时运行（一次一只，切换走设置页/托盘）
- 宠物包执行任何 JS、任意 HTML 宠物、Live2D / Spine
- 在线市场、云端同步、用户脚本、可视化编辑器、物理引擎
- 第三方包联网（平台完全离线）

## ADR（架构决策记录）

| 决策 | v0.3 采用方案 |
| --- | --- |
| 前端技术 | 原生 JavaScript，无框架 |
| 宠物运行方式 | 一个运行时实例 |
| 宠物外观 | SVG（index.html 内置两块画布） |
| 动画执行 | 通用调度（AnimationScheduler）+ 专属 Adapter |
| 宠物描述 | JSON Manifest v1（schemaVersion 1/2/3 逐级迁移，`src/shared/pet-schema.js` 校验） |
| 第三方宠物 | `.mrpet`（zip）：安装期体检 + 声明式 `declarative-svg` 适配器驱动 |
| 宠物包执行代码 | 不允许（只有数据 + SVG 白名单清洗） |
| 事件通信 | 标准化 Event Bus（见 event-system.md） |
| 系统通信 | 受限 IPC（通道集中定义于 src/main/channels.js） |
| 数据存储 | 本地文件（cat-settings.json 不变；新增 platform/installed-pets.json） |
| package name | 保持 `desktop-cat` 不变，保住用户数据目录 |
| 联网要求 | 平台核心能力完全离线 |
