# Pet Runtime 与生命周期

`src/renderer/core/pet-runtime.js` 是所有宠物的统一运行入口。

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
  static containerId = 'pet-cat';       // 挂载的 DOM 容器
  async initialize({ manifest, runtime, host }) {}
  handleEvent(event) {}                 // 标准事件（见 event-system.md）
  update(dt, now) {}                    // 每帧（AnimationScheduler 驱动）
  onSettingsChanged(prev) {}            // 设置广播
  pause() {} resume() {}
  async destroy() {}                    // 清理定时器/监听/状态
}
```

## 宠物切换（PetHost）

`src/renderer/core/pet-host.js` 的 `mount(manifest)`：

1. 按 `manifest.runtime.adapter` 找内置 Adapter 实现，找不到则明确报错；
2. `runtime.destroy()` 卸载旧宠物（清定时器、退监听、删调试钩子）；
3. 切换 DOM 容器显隐（`#pet-cat` / `#pet-corgi`）；
4. `runtime.load` → `runtime.start` → 推送一次设置。

验收标准：切换后旧宠物的动画、定时器、事件监听全部清理，
不残留（tools/v03_check.js 有自动化断言）。

## AnimationScheduler

统一 rAF 调度（`src/renderer/core/animation-scheduler.js`）：

- 帧间隔夹在 120ms 内，防止窗口恢复时猛跳；
- 主进程 `visibility` 事件 + 页面 `visibilitychange` 双路触发停帧/恢复；
- 轻量模式的静止降帧仍由 CatAdapter 内部处理（restful 门控，约 11fps）。
