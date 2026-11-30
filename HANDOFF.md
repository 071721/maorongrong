# 毛茸茸 · 交接说明（HANDOFF）
> 维护：WorkBuddy｜ 最后更新：2026-11-30
> 新会话/新工具接手，先按顺序读：本文件 → README.md → 当前执行清单.md（在做）→ 长期发展清单.md（愿景）→ tools 里的 check 脚本

## 1. 这是什么

Electron 桌面宠物「毛茸茸」：透明无边框置顶窗口，猫/狗/键盘/鼠标全用 SVG 代码绘制，无位图。
仓库：github.com/071721/maorongrong

当前 16 只宠物：黑猫、柯基（手写 SVG + 专属 Adapter）＋
无毛猫/豹猫/布偶猫/阿比猫（tools/gen_cats.py 生成，共用 feline-adapter）＋
十只狗柴犬/哈士奇/金毛/萨摩耶/边牧/澳牧/德牧/田园犬/贵宾/比熊（tools/gen_dogs.py 生成，同用 feline-adapter）。
设置页另有缅因猫花色卡（本体是猫咪包的 mainecoon 花纹，不占独立宠物包）。

## 2. 当前状态（每次改动请更新这一节）

- 源码版本：0.4.0（package.json / package-lock.json；含 v0.3.6g 图层修正、v0.4 共通动画、更新闭环与第 4~12 条）
- 最新构建：dist/毛茸茸-v0.4.0-win64.zip（96MB，含 v0.3.6g + v0.4 共通动画 + 更新校验链路 +
  src/main/updater.js 应用内更新器）；dist/毛茸茸/ 为解包绿色版。
  已另备 ASCII 附件副本 dist/maorongrong-v0.4.0-win64.zip（内容相同，供 GitHub Release 上传）。
  项目根 latest.json 由新包自动生成，version 0.4.0、整包 sha256 c5d1f6642155…、
  buildSha 1c90ce7ab2cc…（包内应用内容指纹，关于页显示前 8 位）；
  已通过 tools/release_check.py 完整自检（270 项断言全绿），v037~v039 新增 8 套测试亦全绿。
  **已发布（2026-11-30 14:45）**：用户人工上传 main 分支 latest.json 与 tag v0.4.0 的 Release 附件；
  远端核对通过——raw latest.json 为 version 0.4.0、buildSha 1c90ce7ab2cc…，GitHub 附件 digest
  `sha256:c5d1f6642155…`、size 101015031 与本地清单/整包完全一致。GitHub 集成写文件仍 403、
  本机 git 仍被代理拦住，后续发版仍需人工上传，除非给集成开 Contents 写权限。
  本地 dist/ 下 7 个 v0.3.x 旧压缩包（含两个安装向导包）已按用户确认送回收站，可还原；
  只保留两个 v0.4.0 包；GitHub 上的旧 Release 保留作回退。
  发版过滤：安装包只带 黑猫/柯基/无毛/豹猫/布偶/阿比 6 个宠物包（tools/build_portable.py RELEASE_PETS），
  十只狗**代码在源码里但没进安装包**（还在调，下次发）。
- 已加入：16 只宠物（含狗）/ 设置页改版（花色卡片化、键位自定义）/ 狗狗共通甩毛动画+吐舌喘气
  （src/renderer/adapters/dog-common.js，柯基验证）/ 四猫对齐黑猫行为（瞳孔跟随、舔毛）/ 发版过滤
- 进行中：十只狗按用户参考图继续调形；狗共通甩毛只在柯基验证过，其他犬种接 dog-common 待做
- 下一步：狗调完后改 RELEASE_PETS 重打包；品种专属动作（见草稿表：歪头/嘹叫/追光标等）按表逐步加
- 当前任务：见 `当前执行清单.md`（12 条**全部完成｜2026-11-30**）：1~3 发布可靠性与更新闭环；
  4 关于页版本+指纹；5~7 撤销/恢复默认/演示；8~10 打断数据化/schema迁移/AnimationSource；
  11 LICENSE；12 宠物包规范+校验器+示例包。宠物库仓库 maorongrong-pets 待建。
- 长期路线：见 `长期发展清单.md`（平台化愿景 + 施工图，定位「毛茸茸是平台，猫只是第一个官方宠物」）

## 3. 怎么跑

- 源码：双击 启动毛茸茸.bat（本地 node_modules/electron 直接跑 .）
- 免安装版：解压 zip，双击 毛茸茸.exe；首次弹「已保护你的电脑」→ 更多信息 → 仍要运行
- 环境：Node 18+，Electron 30；node_modules 已装好，不要重装、不要改名
- 设置存放：%APPDATA%\desktop-cat\cat-settings.json（package.json 的 name 是 desktop-cat，不要改，
  改了等于换应用数据目录）
- 打包：python tools/build_portable.py --zip（发版宠物清单在脚本顶部 RELEASE_PETS；打包后自动生成 latest.json）
- 发版自检：python tools/release_check.py（包体结构 + 8 套回归 + sha256 + latest.json 草稿；
  第 4 条起把包内 build-info.json 的指纹同步写进 latest.json.buildSha；失败 exit 1）

## 4. 目录地图

- main.js 主进程入口
- src/main 键盘钩子/事件总线/宠物包管理/updater.js（退出后替换源码并重启）
- src/shared 事件类型、Manifest 校验与更新清单校验（update-verify.js）
- src/renderer 渲染层（core/pet-host + pet-runtime；services/keyboard-props；
  adapters/：cat（黑猫）、corgi（柯基）、feline（四猫+十狗通用）、dog-common（狗共通行为））
- index.html 全部宠物 SVG（黑猫/柯基手写段 + 生成段）
- pets/ 宠物包（manifest + behaviors）
- tools/ 生成器（gen_cats.py / gen_dogs.py）、抓帧预览（pet_preview / pet_thumb / *_breed_shot）、
  回归（v03*_check.js 8 套 + v037_update_check.js/py + v037_release_check_check.py + v038_update_flow_check.py）、
  发布自检（release_check.py）、打包（build_portable.py，打包后自动生成项目根 latest.json）
- docs/ 效果图与三语截图
- dist/ 构建产物
- 参考软件/ 仅参考，勿提交（里面有 cookies*.txt，属敏感文件，已 gitignore）

## 5. 验证（改完必跑）

- 回归（从旧到新全跑，共 270 项，全部必须绿）：
  node tools/v03_check.js → v031_privacy_check → v031_check → v032_check → v033_check
  → v034_check → v035_check → v036_check（最新，48 项）
- 执行清单第 4~12 条（纯 Node/Python）：v039_build_info_check.py（23）
  + v039_settings_ux_check.py（40）+ v039_architecture_check.py（30）
  + v039_license_petpack_check.py（21）
- 更新链路（纯 Node/Python，无 Electron）：node tools/v037_update_check.js（12 项）
  + python tools/v037_update_check.py（9 项）+ python tools/v037_release_check_check.py（14 项）
  + python tools/v038_update_flow_check.py（18 项，含 Electron-As-Node 实跑）
- Electron 工具要用 `env -u ELECTRON_RUN_AS_NODE ./node_modules/.bin/electron tools/xxx.js` 方式跑
  （agent shell 带的 ELECTRON_RUN_AS_NODE 会让 Electron 秒退，打包版烟测同理）
- 必过项：宠物挂载、打字（键位高亮+爪子到位）、睡觉、切换宠物后无残留、
  瞳孔跟随不整只眼跑、甩毛/舔毛结束无姿态残留
- 没跑过回归不许打包、不许发版

## 6. 发布前检查清单（上次错包就是漏了这步）

**自动（必跑）**：`python tools/release_check.py`
- 解压 zip 到临时目录，断言 毛茸茸.exe / resources/app/src / resources/app/pets / resources/app/package.json
- 断言包内版本与项目根 package.json 一致、official 只含 RELEASE_PETS（狗包没调完别混进去）
- 跑 8 套回归（270 项）、输出 sha256、写 latest.json 草稿；任何一步失败 exit 1

**人工（脚本覆盖不到）**：
- [ ] 双击能出宠物、能打字、能打开设置页
- [ ] 绿色版与安装版分别验一遍
- [ ] 手动更新只覆盖源码，别动 node_modules（应用内 updater.js 已自动跳过）

## 7. 禁止 / 注意

- 不要提交 node_modules、dist 旧包、参考软件/（已 gitignore；里面有 cookies*.txt，属敏感文件）
- 根目录 png 是交付留档（并列图/黑底四态/设置页花色卡）；_迭代中间图/、_甩毛帧/ 是调试中间产物，
  已 gitignore，可整目录清掉但先确认（用户要求删除一律走回收站）
- 只在 Windows 验证过；键盘钩子抓不到管理员权限窗口里的按键
- 无签名 exe 会被杀软误报；受限目录下崩溃先跑 Fix ACL and Run.bat
- 代码生成器是唯一入口：改猫/狗外形改 gen_cats.py / gen_dogs.py 再重新生成，
  别直接改 index.html 生成段（会被下一次生成覆盖）；柯基段例外（手写）
- 猫的节点前缀是 sp/bg/rd/ab 短名（不是 petId），测试别拿 petId 拼 id
- 用户返工习惯：改完必须重拍交付图（缩略图 17 张 + 四态预览 + 并列图 + 设置页花色卡 + docs 三语），
  脚本都在 tools/ 里

## 8. 两份清单（别混用）

- **`当前执行清单.md`**：用户 2026-11-30 贴的 12 条优化任务，**现在就要做**。
  P0 发布可靠性（latest.json + sha256 校验 / release_check.py）→ P1 更新体验 → P2 设置页 →
  P3 行为与宠物包 → P4 分发许可。先做 1/2/11；3 依赖 1，4 依赖 2，12 依赖 9。
  每条做完回第 2 节改状态。
- **`长期发展清单.md`**：建议2 + 《v0.3具体方案》的平台化愿景与施工图。
  定位「毛茸茸是平台，猫只是第一个官方宠物」。四层架构（生态层 / Pet Runtime /
  通用桌面能力 / 安全基础设施）；宠物包（JSON + SVG + 音效，不上传 JS）与插件
  （v0.7 后沙箱）严格分离；v0.2 打底 → v0.3 运行时 → v0.4 .mrpet 宠物包 →
  v0.5 多宠物 → v0.6 创作工坊 → v0.7 插件 SDK → v1.0 开放生态；
  宠物运行完全离线，不急着上云 / 账号 / 第三方 JS。

v0.2/v0.3 已施工完；执行清单 1~12 全部完成，v0.4 .mrpet 宠物包阶段的发布底座已就绪。
任何阶段发版前都必须过第 5 节 270 项回归与第 6 节发布自检脚本。
原文档已留档：docs/建议2.docx、docs/v0.3具体方案.docx（长期清单按原文补全）。
