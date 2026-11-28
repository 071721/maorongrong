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
| behaviors | 否 | 行为参数入口（behaviors/default.json） |
| capabilities | 是 | 申请的能力，白名单见下 |

合法动画名：`idle / typing / blink / sleep / groom / happy / wheel`。
合法能力：`keyboard.activity / mouse.position / mouse.interaction`。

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
