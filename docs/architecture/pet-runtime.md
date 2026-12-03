# Pet Runtime 与生命周期

`src/renderer/core/pet-runtime.js` 是所有宠物的统一运行入口。
v0.6.0 起多了一类**声明式宠物**：外观 SVG + 动画 JSON + 行为状态机全在包里，
由一个通用适配器 `declarative-svg` 按数据驱动，不需要为每只宠物写代码。

## 生命周期

```
unloaded → loading → ready → running ⇄ paused
                ↓              ↓
              error        stopping → unloaded
```

| 状态 | 含义 |
| --- | --- |
| unloaded | 尚未加载 |
| loading | 正在读取 manifest、初始化 Adapter |
| ready | 资源准备完成，可 start |
| running | 正常运行（rAF 循环开启） |
| paused | 暂停动画调度，保留上下文（窗口隐藏时） |
| stopping | 正在清理 |
| unloaded | 释放完成 |

状态切换有校验（`_check`），重复 start/stop 直接抛错，避免资源泄漏。

## Adapter 接口

平台内置 Adapter 实现以下接口（v0.3 的 Adapter 是内置代码，
**绝不**从 manifest 动态加载任意 JS）：

```js
class PetAdapter {
  static id = 'cat';                    // 与 manifest.runtime.adapter 对应
  static containerId = 'pet-cat';       // 静态画布的 DOM 容器
  static createContainer() {}           // 可选：没有静态画布时由适配器自建
  async initialize({ manifest, container, appearance, animations, behaviorTree, host, behaviors }) {}
  handleEvent(event) {}                 // 标准事件（见 event-system.md）
  update(dt, now) {}                    // 每帧（AnimationScheduler 驱动）
  play(name) {} stop() {}               // 可选：设置页演示入口
  getState() {}                         // 可选：调试 / 测试快照
  onSettingsChanged(prev) {}            // 设置广播
  pause() {} resume() {}
  async destroy() {}                    // 清理定时器/监听/状态
}
```

## 宠物切换（PetHost）

`src/renderer/core/pet-host.js` 的 `mount(manifest)`：

两条挂载路径：适配器有静态 `containerId` 就用那块画布切显隐；只提供
`createContainer()` 的（如 `declarative-svg`）由适配器新建 `div.pet-stage`
（标记 `dataset.dynamic='1'`），卸载时整块摘掉，不占内置画布的位置。

1. 按 `manifest.runtime.adapter` 找内置 Adapter 实现，找不到则明确报错；
2. `runtime.destroy()` 卸载旧宠物（清定时器、退监听、删调试钩子、摘动态容器）；
3. 静态画布切显隐，或由适配器新建动态容器；
4. `runtime.load` → `runtime.start` → 推送一次设置；装载成功后才把 manifest /
   外观 / 动画 / 行为写回宿主，失败则回滚到上一只。
5. 声明式包的三件套（appearance / animations / behaviorTree）随 `PET_LOAD` 一起下发，
   渲染层不读文件。

验收标准：切换后旧宠物的动画、定时器、事件监听、动态容器全部清理，
不残留（tools/v03_check.js、tools/v060_declarative_adapter_check.js 有自动化断言）。

## 声明式适配器（declarative-svg）

`src/renderer/adapters/declarative/declarative-svg-adapter.js` 的装载顺序：

1. `MRRSvg.precheck` 粗筛 → `MRRSvg.sanitize` 白名单重建（不通过就整只装不上）；
2. `SvgScene` 建场景，按 `data-part` 索引可动部位；
3. `AnimationEngine.load(animationsDoc)` 编好轨道与关键帧；
4. `BehaviorEngine.load(behaviorTree)` + `start()`，状态机决定播哪条动画；
5. `update()` 每帧先推行为（超时 / one-shot 回 `next`），再推动画。

没有 behaviors.json 时兜底：先找 `idle`，没有再取第一条动画，都没有就用 `fallbackIdle`。
装配失败回报 `{ok:false, rolledBack:true, activeId:<上一只>}`，屏上不留半只宠物。

## AnimationScheduler

统一 rAF 调度（`src/renderer/core/animation-scheduler.js`）：

- 帧间隔夹在 120ms 内，防止窗口恢复时猛跳；
- 主进程 `visibility` 事件 + 页面 `visibilitychange` 双路触发停帧/恢复；
- 轻量模式的静止降帧仍由 CatAdapter 内部处理（restful 门控，约 11fps）。
