# Pet Manifest v1 规范

每只宠物用 `manifest.json` 描述。文件放在 `pets/official/<pet>/manifest.json`。
未来 v0.4 的 `.mrpet` 宠物包直接复用这份规范。

## 示例

```json
{
  "manifestVersion": 1,
  "id": "official.cat.default",
  "name": { "zh-CN": "毛茸茸", "en-US": "Maorongrong Cat" },
  "description": { "zh-CN": "一只跟着你打字的桌面猫" },
  "version": "1.0.0",
  "author": "Maorongrong",
  "runtime": { "minVersion": "0.3.0", "adapter": "cat" },
  "appearance": { "type": "svg" },
  "animations": { "idle": { "type": "native" }, "typing": { "type": "native" } },
  "behaviors": { "entry": "behaviors/default.json" },
  "capabilities": ["keyboard.activity", "mouse.position", "mouse.interaction"]
}
```

## 字段

| 字段 | 必需 | 说明 |
| --- | --- | --- |
| manifestVersion | 是 | 固定为 1 |
| id | 是 | 永久唯一 ID，`official.<pet>.<variant>` 三段小写；发布后不因改名而变 |
| name | 是 | 多语言名称 `{ "zh-CN": "...", "en-US": "..." }` |
| description | 否 | 多语言描述 |
| version | 是 | 宠物版本，语义化版本 |
| author | 是 | ≤80 字符 |
| runtime.adapter | 是 | 内置适配器 id（v0.3：`cat` / `corgi`） |
| runtime.minVersion | 是 | 最低运行时版本 |
| appearance | 是 | `type: svg`；内置宠物的画布在应用 index.html |
| animations | 是 | 声明动画名与类型；v0.3 只支持 `type: "native"`（Adapter 内置实现） |
| behaviors | 否 | 行为参数入口（behaviors/default.json）。v0.5.1 起**真正生效**：主进程读取、归一化后随 `pet:load` 发给渲染层；缺项回落内置默认，越界夹到安全区间 |
| capabilities | 是 | 申请的能力，白名单见下；允许空数组（不订阅任何输入事件） |
| schemaVersion | 否 | v0.6.0 起支持 `1`/`2`/`3`，缺省按 `1` 逐级迁移；只有 `3` 才允许声明式字段 |
| species | 否 | 官方 `cat`/`dog`；其他值必须是 `^[a-z][a-z0-9]{1,15}(-[a-z0-9]{1,15})?$` |
| appearance.entry / viewBox | 否 | `declarative-svg` 包必填，包内 SVG 路径 + `viewBox` 字符串 |
| animations | 是 | v0.6.0 起值也可为 `{"type":"declarative","entry":"animations.json"}` |
| preview.entry | 否 | 设置页缩略图，包内相对路径；缺文件只 warning |

合法动画名：`idle / typing / blink / sleep / groom / happy / wheel / shake`。
合法能力：`keyboard.activity / mouse.position / mouse.interaction`。

## v3 声明式字段（v0.6.0）

`runtime.adapter` 写 `declarative-svg` 时，manifest 升级到 schemaVersion 3 并补齐三个资源入口：

```json
{
  "schemaVersion": 3,
  "id": "community.fox.demo",
  "species": "fox",
  "runtime": { "adapter": "declarative-svg", "minVersion": "0.6.0" },
  "appearance": { "type": "svg", "entry": "pet.svg", "viewBox": "0 0 200 200" },
  "animations": { "idle": { "type": "declarative", "entry": "animations.json" } },
  "behaviors": { "entry": "behaviors.json" },
  "preview": { "entry": "preview.svg" }
}
```

三项资源缺一即 error（不是 warning）：外观、动画、行为都必须显式声明，
渲染层不猜。完整样例见 `examples/pet-package-fox-demo/`。

## capabilities 的执行状态（v0.3.1）

capabilities 不再只是声明：PetHost 在分发标准事件前会按 manifest.capabilities
**门控**，未申请能力的宠物收不到相应事件。事件类型到能力的映射
（src/shared/event-types.js `capabilityFor()`）：

| 标准事件 | 所需 capability |
| --- | --- |
| `keyboard.activity` | `keyboard.activity` |
| `mouse.moved` | `mouse.position` |
| `mouse.wheel` | `mouse.interaction` |
| `mouse.button`（v0.3.2 新增，鼠标左右键） | `mouse.interaction` |
| `pet.clicked` / `pet.dragged` | `mouse.interaction` |
| `runtime.*`（生命周期/可见性） | 无需申请，始终允许 |

v0.3 内置宠物申请了全部三项，行为不变。这是能力系统的第一步；
文件系统、网络、剪贴板等更高风险能力仍属预留，不在 v0.3 实现。

## 预留功能（v0.3 未接入，仅为后续版本留位）

- **behaviors/default.json**：行为参数（v0.5.1 起真正执行）。主进程 `PetPackageManager.readBehaviors()`
  读取并归一化，随 `pet:load` 下发；`cat` / `corgi` / `feline`（含全部猫狗品种）三类 Adapter 都从这份参数取节奏。
  文件缺失、>64 KB、JSON 解析失败、entry 指向宠物目录之外，一律回落内置默认值（不报错装不上）。
  可调参数（区间写成 `[min,max]` 毫秒，越界自动夹住，顺序颠倒自动交换）：

  | 键 | 默认 | 安全区间 | 影响 |
  | --- | --- | --- | --- |
  | `blink.everyMs` | `[2200,5400]` | `[300,120000]` | 眨眼间隔 |
  | `blink.durationMs` | `110` | `[40,2000]` | 单次闭眼时长 |
  | `idle.everyMs` | `[3500,8500]` | `[500,300000]` | 待机随机小动作间隔 |
  | `groom.chance` | `0.6` | `[0,1]` | 每次检查触发舔毛的概率 |
  | `groom.checkEveryMs` | `[6000,10000]` | `[1000,120000]` | 舔毛检查间隔 |
  | `groom.durationMs` | `[3000,4500]` | `[500,30000]` | 单次舔毛时长 |
  | `groom.restMs` | `[15000,30000]` | `[0,300000]` | 两次舔毛之间的休息 |
  | `typing.lookMs` | `1600` | `[200,10000]` | 打字后看向屏幕的保持时间 |
  | `typing.autoReleaseMs` | `2000` | `[200,10000]` | 按键虚拟释放的宽限 |
  | `sleep.afterMs` | `300000` | `[60000,7200000]` | 无操作多久睡觉（设置里 `sleepMin` 优先，0 = 不睡） |
  | `sleep.wakeShakeMs` | `360` | `[100,2000]` | 起床气抖身时长 |
  | `happy.tailWagMs` | `1600` | `[200,10000]` | 摸头摇尾时长 |

- **第三方宠物包**（`.mrpet`）：v0.5.1 已支持安装/卸载，zip 根目录必须带 `manifest.json`，
  解到 `<userData>/pets/<id>`；同 id 以内置为准，第三方不能覆盖官方宠物。
  v0.6.0 起安装期还会把声明式包的外观 SVG、animations.json、behaviors.json 全部过一遍校验，
  任何一项不过都不落盘（见 docs/宠物包规范.md §2.4）。

## 校验（src/shared/pet-schema.js，主进程）

- 结构与类型逐字段校验，错误明细列出；**失败直接跳过该宠物**，不拖垮启动。
- 清洗：只保留规范字段，杜绝 manifest 夹带任意键值。
- 资源路径（appearance.entry / behaviors.entry）必须是包内相对路径：
  禁绝对路径、盘符、协议头（`file:` `http:`）、`..` 穿越、控制字符。
- 单文件 ≤64KB；JSON 解析失败即拒绝。
- 对不支持的 adapter 明确报错。

## 已安装宠物记录

`%APPDATA%/desktop-cat/platform/installed-pets.json`（数组结构，为 v0.4 留模型）：

```json
{
  "schemaVersion": 1,
  "activePetId": "official.cat.default",
  "installed": [ { "id": "official.cat.default", "version": "1.0.0", "source": "builtin" } ]
}
```

切换宠物（托盘菜单）只接受已扫描且校验通过的 id。
