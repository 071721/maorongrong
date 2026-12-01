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
| behaviors | 否 | 行为参数入口（behaviors/default.json）。**v0.3 预留**：字段会被校验（路径安全），但 Runtime 不加载执行；内置宠物的行为参数仍硬编码在 Adapter 里，接入计划见下 |
| capabilities | 是 | 申请的能力，白名单见下；允许空数组（不订阅任何输入事件） |

合法动画名：`idle / typing / blink / sleep / groom / happy / wheel`。
合法能力：`keyboard.activity / mouse.position / mouse.interaction`。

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

- **behaviors/default.json**：内置宠物的行为参数（睡眠/眨眼/舔毛阈值等）目前
  硬编码在各自 Adapter 中；manifest 里的 behaviors.entry 会被校验路径安全性，
  但 Runtime 不会读取执行。参数外置计划在 v0.4 与宠物包格式一起落地。
- **第三方宠物包**（.mrpet）与插件系统：未开发。当前只有 `pets/official/*`
  内置宠物，事件隐私边界与能力门控已提前就位，为 v0.4 铺路。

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
