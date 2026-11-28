# 标准事件系统

平台统一接收操作系统输入，转成标准事件后分发给宠物。
未来任何宠物都不再各自接入 uiohook-napi。

## 事件分类（src/shared/event-types.js）

| 类别 | 事件 | payload | 说明 |
| --- | --- | --- | --- |
| Keyboard | `keyboard.activity` | 内部事件：`{ hand, keyCategory, name, state }`；通用事件：`{ hand, keyCategory, state }` | 键盘活动；`name` 仅官方内置宠物可见 |
| Mouse | `mouse.moved` | `{ x, y, sx, sy, sw, sh }` | 窗口内局部坐标 + 所在屏幕工作区信息 |
| Mouse | `mouse.button` | `{ button, state }` | 鼠标按键（`left/right/middle/...`）按下/释放；与键盘同受隐私/焦点截断 |
| Mouse | `mouse.wheel` | `{}` | 滚轮 |
| Runtime | `runtime.visibility` | `{ visible }` | 窗口显隐（暂停/恢复渲染循环） |

统一结构：

```json
{ "type": "keyboard.activity", "timestamp": 1795850000000,
  "source": "platform", "payload": { "hand": "left", "keyCategory": "letter", "state": "down" } }
```

## 内部事件 vs 通用事件（P0-2 边界）

`keyboard.activity` 存在两种形态：

- **通用事件**（所有宠物）：`payload = { hand, keyCategory, state }`。第三方实现
  只知道「左手按了一个字母键」，拿不到具体按键。
- **内部事件**（官方内置宠物）：额外带 `name`（具体按键名）。只有 id 以
  `official.` 开头的宠物在键帽高亮、弹出按键等视觉反馈里使用。

边界由 **PetHost 在分发前强制执行**（`src/renderer/core/pet-host.js`）：非官方
宠物的 `keyboard.activity` 事件会被 `MRREvents.stripKeyDetail()` 剥掉 `name`
再交给 Adapter。主进程隐私截断（见下）不受影响，且永远优先于这层剥离。

此外 PetHost 会按 manifest 的 `capabilities` 门控事件分发：未申请对应能力的
宠物收不到相应事件（映射见 manifest-v1.md）。

## 隐私边界（重要）

- **隐私模式在主进程源头截断**（InputManager）：`keyboard.activity` /
  `mouse.wheel` / `mouse.button` 根本不会进入事件流，渲染层无论怎么改都拿不到按键。
- 设置面板有焦点时输入完全被忽略。
- 打字计数是本机独立功能（只记次数、不记内容），隐私模式下照常计。
- 事件**不允许写入日志**，不落盘。
- `name`（具体按键）只供内置 Adapter 做键帽高亮/弹出字用；
  通用 payload 只带 `hand` + `keyCategory` + `state`。v0.4 第三方宠物拿不到
  具体按键——这个边界已由 PetHost 在代码里强制执行（见上节），不只是文档约定。
- `mouse.button`（鼠标左右键按下/释放，v0.3.2 新增）：payload 只含
  `button` + `state`，不携带坐标；capability 为 `mouse.interaction`。
  与键盘/滚轮同受主进程源头截断策略（见上）。

## 流转路径

```
uiohook-napi / 光标轮询
   → InputManager（主进程，转标准事件 + 隐私截断）
   → MainEventBus（onAny 转发）
   → IPC channel "platform:event"
   → PetHost（渲染层收口）
   → PetRuntime.dispatch(event)
   → 当前 Adapter.handleEvent(event)
```

## 事件优先级（AnimationRouter 约定值）

| 优先级 | 类别 | 例 |
| --- | --- | --- |
| 100 | 强制控制 | 隐私模式、销毁 |
| 90 | 用户互动 | 摸头、拖动 |
| 80 | 键盘输入 | 打字 |
| 60 | 鼠标互动 | 跟随、滚轮 |
| 40 | 自动行为 | 舔毛 |
| 30 | 睡眠 | |
| 10 | 待机装饰 | 歪头、抖耳 |

高优先级打断低优先级（打字打断舔毛），低优先级不能覆盖高优先级。
Adapter 在 `animations` 表里声明各动画的优先级。
