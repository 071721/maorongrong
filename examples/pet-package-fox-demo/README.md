# 小狐狸示例包（declarative-svg）

这是给第三方作者看的**最小可运行声明式宠物包**：一只会呼吸、眨眼、跟着打字、待久了会睡的小狐狸。
没有一行代码，全部由包内文件描述。

## 文件

| 文件 | 作用 |
| --- | --- |
| `manifest.json` | 宠物身份与资源入口（`runtime.adapter` 为 `declarative-svg`） |
| `pet.svg` | 外观。用 `data-part` 标出可动部位：`root` / `body` / `head` / `tail` / `eye-left` / `eye-right` |
| `animations.json` | 动画：`idle`（含眨眼）/ `typing` / `happy` / `sleep` / `shake` |
| `behaviors.json` | 状态机：待机 → 打字 → 待机，点击变开心，待久了睡觉 |
| `preview.svg` | 设置页缩略图（96×96，可选） |

## 校验

```bash
node tools/validate_animation.js examples/pet-package-fox-demo/animations.json
node tools/validate_behavior.js examples/pet-package-fox-demo/behaviors.json
```

安装时还会再检查一遍：外观 SVG 必须通过安全粗筛（无 `script` / 事件属性 / 外部 URL 等），
动画与行为文件必须能按格式 v1 解析；任何一项不过，整个包不会被装上。

## 打包与安装

把**包内文件**（不是外层文件夹）压成 zip，后缀改成 `.mrpet` 即可在设置页「宠物 → 安装宠物包」里选择：

```bash
cd examples/pet-package-fox-demo
zip -r ../../dist/fox-demo.mrpet manifest.json pet.svg animations.json behaviors.json preview.svg
```

Windows 上也可以在资源管理器里全选这五个文件 → 右键「发送到 → 压缩(zipped)文件夹」→ 改名 `.mrpet`。

## 改动建议

- 调动作：改 `animations.json` 的 `keyframes`（`at` 是 0–1 的进度，不是毫秒）。
- 加状态：先在 `behaviors.json` 的 `states` 里写状态和它播的动画，再补 `transitions`。
- 换外观：保持 `data-part` 名字与 `viewBox` 不变，动画就能继续用；部件缺了只会丢那条轨道并给 warning。
- 第一版不开放 `text` / SMIL 动画 / 外部图片，画什么都得是包内的静态 SVG 图形。
