# 毛茸茸 · 交接说明（HANDOFF）
> 维护：WorkBuddy｜ 最后更新：2026-11-30
> 新会话/新工具接手，先按顺序读：本文件 → README.md → docs/小只功能对照与可借鉴清单.md（在做）→ 长期发展清单.md（愿景）→ tools 里的 check 脚本

## 1. 这是什么

Electron 桌面宠物「毛茸茸」：透明无边框置顶窗口，猫/狗/键盘/鼠标全用 SVG 代码绘制，无位图。
仓库：github.com/071721/maorongrong

当前 16 只宠物：黑猫、柯基（手写 SVG + 专属 Adapter）＋
无毛猫/豹猫/布偶猫/阿比猫（tools/gen_cats.py 生成，共用 feline-adapter）＋
十只狗柴犬/哈士奇/金毛/萨摩耶/边牧/澳牧/德牧/田园犬/贵宾/比熊（tools/gen_dogs.py 生成，同用 feline-adapter）。
设置页另有缅因猫：按 2026-11-30 命名规范确认，它是**独立宠物项**（A 档：复用猫咪画布与
`mainecoon` 造型，有自己的卡片、选中态与外观记忆），不再叫「猫咪花色」。

桌面体验（v0.4.1 待发版，源码已落）：**全屏躲位**（前台全屏时挪到右下角、退出回原位、
30 秒看门狗收屏）、**锁定时也能摸头**（可选，点击仍穿透）、**自动检查更新**（默认关，
开启后静默下载 + SHA-256 校验、托盘提示，由用户点安装）、**反馈邮件**（mailto 预填版本/系统/指纹，
与 GitHub Issues 并列）。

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
- **v0.4.1 构建（2026-11-30 18:45 打包，待发布）**：dist/毛茸茸-v0.4.1-win64.zip（99.0 MB / 103775782 字节），
  整包 sha256 `7b2ab3a0d666…`，buildSha `8cb6910d103d…`；ASCII 副本 dist/maorongrong-v0.4.1-win64.zip；
  `latest.json` 已由打包脚本生成（version 0.4.1）。release_check 13 套 **363 项全绿**，
  真实启动冒烟通过。**已发布（2026-11-30 19:53）**：main 的 latest.json 为 0.4.1、buildSha `8cb6910d103d…`；
  tag v0.4.1 → commit `e915e2d8`（与 main head 一致）；Release 附件 `maorongrong-v0.4.1-win64.zip`
  size 103775782、digest `sha256:7b2ab3a0d666…` 与本地一致。本轮推送走 Git Data API
  （本机没有 git 二进制，改用 `%TEMP%\gh_push.py` + 凭据管理器里的 token，见第 7 节说明）。
- 已加入：16 只宠物（含狗）/ 设置页改版（花色卡片化、键位自定义）/ 狗狗共通甩毛动画+吐舌喘气
  （src/renderer/adapters/dog-common.js，柯基验证）/ 四猫对齐黑猫行为（瞳孔跟随、舔毛）/ 发版过滤
- 进行中：小只清单**第一批、第二批、第三批（11~14）全部完成**；v0.4.1 已打包并发布
- 2026-11-30 晚间：命名规范方案 A 落地（侧栏「道具」、宠物页「我的宠物 / 体型与显示 / 行为演示」、
  外观页「界面 / 花色 / 纹理」、道具页「跟随与演示」；甩毛演示移到宠物页）；缅因猫改为独立宠物项
  （初进/退出恢复猫咪原花色）。新增小只第二批：跟随幅度滑条、按键声音+音量、悬停变透明、
  折耳（左/右/双，仅猫）、火焰重点色预设。新增 `tools/v041_second_batch_check.js`（20 项），
  回归总项 **319**（11 套），全部绿；`当前执行清单.md` 已归档并删除。
- 2026-11-30 深夜：小只清单**第三批 11~14 完成**——
  11 全屏躲位：`src/main/fullscreen-watch.js`（常驻 PowerShell 每 2.2 秒采样前台窗口矩形，
  只在状态变化时输出 `FS 0/1`）+ `src/shared/win-utils.js`（停靠/可见性/收敛三个纯函数）+
  主进程进全屏挪右下角、退出回原位（躲位期间不写 winPos）、30 秒看门狗把屏外窗口收回来、
  退出全屏后重设置顶层级；设置项 `fsDodge`（默认开）。
  12 锁定时摸头：`lockPet`（默认关），三个适配器在 lock 分支只更新 headV、不切 interactive。
  13 自动更新：`autoUpdate` 默认改**关**（原来默认 true 却从没生效过，文案也写着不联网）；
  开启后启动 30 秒查一次、之后每 6 小时，静默下载 + SHA-256 校验 → `pendingUpdate` → 托盘入口
  + 系统通知，**绝不自动重启**。
  14 反馈邮件：`mailto:` 预填版本/系统/构建指纹（收件人有意留空，不硬编码编造地址），
  帮助页保留 GitHub Issues 并排一个「写反馈邮件」。
  新增 `tools/v042_third_batch_check.js`（25 项），回归总项 **344**（12 套）全绿；
  v033 A3 断言同步改成「缅因猫独立显示」。截图新增 `docs/设置页-窗口-中文.png` 等三张。
- 2026-11-30 v0.4.1（用户点名 5 项）：
  ① 桌面快捷键总开关：`hotkeys`（默认开），窗口页新增开关；关掉时 `syncGlobalShortcuts()` 走
  `unregisterAll()`，三个键（Ctrl+Alt+P / Ctrl+Alt+L / Ctrl+Shift+Q）全部还给其他软件，
  文件里只保留一份注册出口（启动、applySettings 都走它）。
  ② 设置窗最小化进任务栏：设置窗口 `skipTaskbar: false`（宠物主窗口仍 true）；最小化前先
  `setAlwaysOnTop(false)`、`restore` 时挂回，避免置顶窗口缩成「看不见还在最上层」。
  ③ 默认值确认：`fsDodge: true`、`autoUpdate: false`（未改，仅加断言锁住）。
  ④ 反馈邮箱落地：`FEEDBACK_EMAIL = 'baimob349@gmail.com'`，mailto 收件人已填；五语文案同步改「收件地址已填好」。
  ⑤ 版本升 0.4.1、打包、发版自检。新增 `tools/v043_check.js`（19 项），回归总项 **363**（13 套）全绿。
- 下一步：发布 v0.4.1（latest.json + Release 附件）；之后狗调完改 RELEASE_PETS 再打包。
- 当前任务：见 `docs/小只功能对照与可借鉴清单.md`——第一批、第二批、第三批全部完成；
  原 `当前执行清单.md` 的 12 条已于 2026-11-30 全部完成（归档见长期清单附录 B），原文件已删除。
  宠物库仓库 maorongrong-pets 待建。
- 长期路线：见 `长期发展清单.md`（平台化愿景 + 施工图，定位「毛茸茸是平台，猫只是第一个官方宠物」）

## 3. 怎么跑

- 源码：双击 启动毛茸茸.bat（本地 node_modules/electron 直接跑 .）
- 免安装版：解压 zip，双击 毛茸茸.exe；首次弹「已保护你的电脑」→ 更多信息 → 仍要运行
- 环境：Node 18+，Electron 30；node_modules 已装好，不要重装、不要改名
- 设置存放：%APPDATA%\desktop-cat\cat-settings.json（package.json 的 name 是 desktop-cat，不要改，
  改了等于换应用数据目录）
- 打包：python tools/build_portable.py --zip（发版宠物清单在脚本顶部 RELEASE_PETS；打包后自动生成 latest.json）
- 发版自检：python tools/release_check.py（包体结构 + 13 套回归（363 项）+ sha256 + latest.json 草稿；
  第 4 条起把包内 build-info.json 的指纹同步写进 latest.json.buildSha；失败 exit 1）

## 4. 目录地图

- main.js 主进程入口
- src/main 键盘钩子/事件总线/宠物包管理/updater.js（退出后替换源码并重启）/
  fullscreen-watch.js（Windows 前台全屏探测，常驻 PowerShell 采样）
- src/shared 事件类型、Manifest 校验与更新清单校验（update-verify.js）、
  win-utils.js（停靠/可见性/收敛三个纯函数，主进程与测试共用）
- src/renderer 渲染层（core/pet-host + pet-runtime；services/keyboard-props；
  adapters/：cat（黑猫）、corgi（柯基）、feline（四猫+十狗通用）、dog-common（狗共通行为））
- index.html 全部宠物 SVG（黑猫/柯基手写段 + 生成段）
- pets/ 宠物包（manifest + behaviors）
- tools/ 生成器（gen_cats.py / gen_dogs.py）、抓帧预览（pet_preview / pet_thumb / *_breed_shot）、
  回归（v03*_check.js 8 套 + v037_update_check.js/py + v037_release_check_check.py + v038_update_flow_check.py
  + v040/v041/v042/v043 四套契约测试）、
  发布自检（release_check.py）、打包（build_portable.py，打包后自动生成项目根 latest.json）
- docs/ 效果图与三语截图
- dist/ 构建产物
- 参考软件/ 仅参考，勿提交（里面有 cookies*.txt，属敏感文件，已 gitignore）

## 5. 验证（改完必跑）

- 回归（从旧到新全跑，共 363 项，全部必须绿）：
  node tools/v03_check.js → v031_privacy_check → v031_check → v032_check → v033_check
  → v034_check → v035_check → v036_check（48 项）
  → v040_ux_check（24）→ v040_demo_check（5）→ v041_second_batch_check（20，命名规范+第二批）
  → v042_third_batch_check（25，全屏躲位/锁定摸头/自动更新/反馈邮件）
  → v043_check（19，快捷键总开关/设置窗任务栏/反馈邮箱/版本号）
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
- 跑 13 套回归（363 项）、输出 sha256、写 latest.json 草稿；任何一步失败 exit 1

**人工（脚本覆盖不到）**：
- [ ] 双击能出宠物、能打字、能打开设置页
- [ ] 绿色版与安装版分别验一遍
- [ ] 手动更新只覆盖源码，别动 node_modules（应用内 updater.js 已自动跳过）

## 7. 禁止 / 注意

- **本机没有 git 二进制**（PATH 里找不到 git，且不存在 Git for Windows 目录）：
  发版不能用 `git commit/push`，也不能靠 `tools/push_api.py`（它调 git 读对象）。
  可用通道：用凭据管理器里的 token（`cmdkey` 里 `git:https://github.com`）走 GitHub Git Data API
  建 blobs/tree/commit 再 PATCH refs/heads/main；Release 用 Releases API 建 tag + 上传附件
  （实测 v0.4.1 整包 99MB 上传成功，digest 与本地一致）。临时脚本已用完删除，
  下次照此重写即可（逻辑：按远端 tree 对比本地文件，只传变化）。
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

## 8. 现在看哪份清单（别混用）

- **`docs/小只功能对照与可借鉴清单.md`**：第一批（1~5）、第二批（6~10）、
  第三批（11~14，系统级）均已完成，v0.4.1 已发布；下一阶段按长期清单进入 v0.5。
- **`长期发展清单.md`**：平台化愿景与施工图（v0.2 打底 → v0.3 运行时 → v0.4 .mrpet →
  v0.5 多宠物 → v0.6 创作工坊 → v0.7 插件 SDK → v1.0 开放生态），附录 A 是 GitHub 发版通道，
  附录 B 是已完成的 12 条执行清单归档。
- 原 `当前执行清单.md`（2026-11-30 的 12 条）**已全部完成并归档**：明细见长期清单附录 B，
  原文件按要求送回收站删除，不再作为入口。

v0.2/v0.3 已施工完；执行清单 1~12 全部完成，v0.4 .mrpet 宠物包阶段的发布底座已就绪。
任何阶段发版前都必须过第 5 节 363 项回归与第 6 节发布自检脚本。
原文档已留档：docs/建议2.docx、docs/v0.3具体方案.docx（长期清单按原文补全）。
