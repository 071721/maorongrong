# 毛茸茸 · 交接说明（HANDOFF）
> 维护：WorkBuddy｜ 最后更新：2026-12-06
> 新会话/新工具接手，先按顺序读：本文件 → README.md → docs/小只功能对照与可借鉴清单.md（在做）→ 长期发展清单.md（愿景）→ tools 里的 check 脚本

## 1. 这是什么

Electron 桌面宠物「毛茸茸」：透明无边框置顶窗口，猫/狗/键盘/鼠标全用 SVG 代码绘制，无位图。
仓库：github.com/071721/maorongrong

当前 16 只宠物：黑猫、柯基（手写 SVG + 专属 Adapter）＋
无毛猫/豹猫/布偶猫/阿比猫（tools/gen_cats.py 生成，共用 feline-adapter）＋
十只狗柴犬/哈士奇/金毛/萨摩耶/边牧/澳牧/德牧/田园犬/贵宾/比熊（tools/gen_dogs.py 生成，同用 feline-adapter）。
设置页另有缅因猫：按 2026-11-30 命名规范确认，它是**独立宠物项**（A 档：复用猫咪画布与
`mainecoon` 造型，有自己的卡片、选中态与外观记忆），不再叫「猫咪花色」。

桌面体验（v0.4.1/v0.4.3 已发版）：**全屏躲位**（前台全屏时挪到右下角、退出回原位、
30 秒看门狗收屏）、**锁定时也能摸头**（可选，点击仍穿透）、**自动检查更新**（默认关，
开启后静默下载 + SHA-256 校验、托盘提示，由用户点安装）、**反馈邮件**（mailto 预填版本/系统/指纹，
与 GitHub Issues 并列）。

## 2. 当前状态（每次改动请更新这一节）

- **2026-12-06 v0.6.5 窗口位置两条已发布**：① 拖动不保存——根因是 `main.js` 只挂 `win.on('moved')`，而猫的拖动是自绘的（`input-manager` 逐帧 `setPosition`），实测 `setPosition` 连发 6 次 → `move=7`、`moved=0`；改为同时挂 `move` + `moved`，统一走 `onWinMoved()`（`fsDocking` 守卫 + 400ms 防抖），`rememberWinPos` 写盘前比对 `lastSavedPos`，没动过不写。② 贴边被拉回——`createWindow` 原先把 `winPos` 硬夹进 `workArea ±4`；改为先判 `WinUtils.visibleIn(saved, workAreas())`，≥60×60 可见就原样、否则 `clampRect` 到最近屏；`win-utils` 的 40 提为常量 `MIN_VISIBLE = 60` 并导出（`restoreFromFullscreen` / `ensureOnScreen` 同享）。③ 兜底：托盘「快速调节」加「把猫放回屏幕中央」（`recenterWindow`），五语补 `trayRecenter`。测试新增 `tools/v068_window_pos_check.js`（**19 项**）并注册；红基线三组（删 `move` 监听 → A1 红；60→40 → 5 项红；恢复分支 `if (false)` → A4 红），叠加时 12/19，跑完即还原（`main.js` `2AE377AB…EC609`、`win-utils.js` `F6D8F57A…6886C`）。全量回归 **33 套 937 项全绿**；v042 25/25、v046 43/43 不受影响。提交 `f4de7f7`（代码）、`2aaf572`（§三十九 + 三处文档）、`14224e3`（发版物料）。**已发布**：版本 0.6.4 → **0.6.5**（`package.json` version + description、`package-lock` 两处、`latest.json` 四处），新增 `docs/release-notes-v0.6.5.md`，README 置顶段换 v0.6.5「当前源码 / 已发布」（v0.6.4 降为历史），「下载」节换 `maorongrong-v0.6.5-win64.zip`。打包 `dist\毛茸茸-v0.6.5-win64.zip`（**152,037,212 B** / sha256 `94fc1780…7e73`、buildSha `f8dbb440…93fd`；解压 315 MB），ASCII 副本 `dist\maorongrong-v0.6.5-win64.zip` 同 sha。`release_check.py` 四步一次通过（回归 937 项 + sha256 + latest 草稿），推 main 后 `release_push.py all` 建 Release **v0.6.5（非草稿）**、资产上传 201、GitHub digest 与本地 sha256 一致；远端 `latest.json` 200 = 0.6.5，下载 HEAD 302→200、`Content-Length` 152,037,212。**逐条见 `docs/修复清单-改动说明.md` §三十九**。
- **2026-12-06 v0.6.4 发版（稳定性修复三处 + CAT 舌头两项，已发布）**：版本 0.6.3 → **0.6.4**（`package.json` 的 version 与 description 里的版本号、`package-lock.json` 两处、`latest.json` 四处），新增 `docs/release-notes-v0.6.4.md`，README 顶部置顶段换 v0.6.4「当前源码 / 已发布」并挂 Release 链接（v0.6.3 段降为历史版本），「下载」节换 `maorongrong-v0.6.4-win64.zip`。打包 `dist\毛茸茸-v0.6.4-win64.zip`（**152,035,679 B** / sha256 `2904452b…f5b0`、buildSha `30730d6a…94e9`；解压 315 MB），复制 ASCII 名 `dist\maorongrong-v0.6.4-win64.zip`（两文件 sha 相同）。`release_check.py` 第一次跑时 **v066 C3[哈士奇/A]、C3[哈士奇/空格] 两项红**（drift 超过 0.25px），单跑 v066 **164/164**、C3 全部 drift≈0.02 —— 判为批量连跑时 CPU 负载（ComfyUI PID 3436 常驻、整机 63~69%）导致采样抖动，非产品回归；原样复跑即 **32 套 918 项全绿 + sha256 2904452b + latest 草稿写入**。提交 `bf02773` 后推 main，`release_push.py all` 建 Release **v0.6.4（非草稿）**、资产上传 201、GitHub digest 与本地 sha256 一致；远端 `latest.json` 与本地逐字节一致，`releases/latest` 指向 v0.6.4、资产 152,035,679 B 可下载（HEAD 200）。**踩到同一批老坑**：`description` 版本号必须一起改（否则 v050_sync_check 直接终止发版）；`release_push.py latest` 的 GET `contents/latest.json` 仍返回 404（脚本该步路径少了 `/repos/{owner}/{repo}`，但 git 已推过 latest.json，远端内容正确，不影响自动更新）。
- **2026-12-06 v0.6.4 收尾：v066 归零判定拆两档（只改测试，未发版）**：全量回归里 `E3[贵宾]` 报 `maxΔ=0.1500` 卡在阈值上。复刻动作序列跑了 15 次（另加金毛 8 次）：**rigX/rigRot 每一次都是 0.000**，越线只可能来自 `tail`；对照组完全不操作静置 4s，尾巴自己就摆 0.46~3.66°、歪头到 3.2°。根因是 `feline-adapter.js` 的 `idle()` 每 3.2~8s 随机给 `tailWag ±5°`／歪头 `±4.5°`／抖耳 8~16°，而 E1/E3 是「某帧 vs 甩毛前某帧」的逐点比较，差值里混着待机相位 —— **这个口径对带待机动画的通道没有判别力**（顺带发现 E1 的 0.02 更脆：贵宾 1/15、金毛 1/8 越线）。改为两档：`rig` 两通道严格 ≤0.02（比原 E3 的 0.15 更严）+ 头/尾只判「没超出待机动画合法量程」（tail 5.5／headRot 10／headX 2.5，防跑飞粗筛）；`earSum` 从判定里去掉（左右反相、和恒 0）。**红基线证明拆档后仍能抓缺陷**：让 `dog-common` 的 recover 永久停在 30% 残差 → v066 **129/164**，35 项转红（E3×3 rigΔ 0.38/0.75/1.11、D2/D3/D4×2、C3/C4/C5×21），E3 的待机档比值只有 10~43% 说明是严格档抓住的；跑完即还原、哈希校验一致。正常 **164/164**（rigΔ 恒 0.0000）。提交 `69b4d03`。**逐条见 `docs/修复清单-改动说明.md` §三十八**。
- **2026-12-05 v0.6.4 CAT 舌头两项（未发版）**：① **CAT-T1 复核结论是「无缺陷」** —— 原判「黑猫 `$('tongue')` 找不到节点、实际是 `cg-tongue`」是误报：`#tongue` 在 `#pet-cat`（`index.html:361`），`#cg-tongue` 在 `#pet-corgi`（`index.html:546`，`cg-` 是 corgi 前缀），而 `cat-adapter.js:12` 的 `$` 不拼前缀所以正确命中；实测黑猫舔毛时 `#tongue` opacity 0↔1.0、transform 平滑、零 NaN。**故未改 `cat-adapter.js`**，只把 `tools/v064_tongue_check.js` 的 D 段重写（**56→58 项**）：纠正旧 D2「用 `cg-tongue` 验黑猫」的自欺，新增 D3 节点归属不串、D4 柯基自驱动。② **CAT-T2 已修**：`sphynx/bengal/ragdoll/abyssinian` 四只 `groom: true` 却缺 `tongueY`，`feline-adapter.js:766` 的 `headPoint({x:340,y:def.tongueY})` 得 `undefined` → `translate(NaN NaN) scale(0.93 NaN)`；**只补数据**，四只各加 `tongueY: 250`（依据 `tools/gen_cats.py:113` 的 `translate(340 250)`、黑猫 `MOUTH` 同值），通用逻辑一字未动；新增 `tools/v067_cat_tongue_y_check.js`（**35 项**）并注册。③ **测试基础设施**：`v065`/`v066` 去掉 `app.disableHardwareAcceleration()` —— 软件栅格下萨摩耶/比熊（白毛大模糊区）单帧 35~45ms，锁 60fps 也追不上，闸门恒报环境异常；开 GPU 后十只狗 16.7~17.2ms，断言阈值一个没动。验收：v064 **58/58**、v065 **82/82**、v066 **164/164**、v067 **35/35**、全量 **918 项全绿**（32 套；此前记的 917 是 v066 有 1 项失败、少计了那一行 PASS）。红基线全部重验：摘 `shake.headDx` → v065 62/82（20 红）；去 `toRigPoint` 反变换 → v066 143/164（21 红）；黑猫取节点拼 `cg-` → v064 D2 红；删四猫 `tongueY` → v067 18 红，均跑完即还原、哈希一致。提交 `057457b`（CAT-T2）、`c89b032`（CAT-T1 断言）、`5be88d1`（测试基础设施）。**逐条见 `docs/修复清单-改动说明.md` §三十五~§三十七**。
- **2026-12-05 v0.6.4 稳定性修复 Batch 3（只加测试，未发版）**：v0.6.3 的身体甩毛此前没有回归覆盖，本轮补 `tools/v066_body_shake_check.js`（**164 项**），`src/` 一行未动。A 十只狗逐通道量真实 SVG 摆幅（bodyRot/bodyDx/headRot/headDx/earL/earR/tailRot，要求左右耳反相），带 60fps 采样闸门（dt 12~22ms、n≥20）；B 用「手臂 d 的终点 = rig 局部坐标」验证 `rigPoint/toRigPoint` 互逆（局部不动 + 屏幕随身体摆，两端同时成立），连甩两轮查浮点累积；C 以键帽 `polygon.top` 屏幕中心为基准，验证甩毛中打字打断后爪子仍钉在键帽上、松键回静止落点、另一只爪局部坐标不漂；D 六类打断/恢复；E 7 个甩毛通道归零且保留睡眠倾角与摸头抬升。红基线（临时去掉 `toRigPoint` 与 rig 的 `shakeBodyDx`，跑完即还原、哈希校验一致）：**34 项转红**（A2×10、B1×3、B3×3、C3×9、C5×9）。全量回归 **881 项全绿**（717+164）。提交 `2c4238e`（套件+注册）、`1f3921c`（审阅 diff）。**逐条见 `docs/修复清单-改动说明.md` §三十四**。
  **三条测试侧坑（既有行为，不是缺陷）**：① `dog-common` 的 `nextAt` 从绝对 0 起算，新挂载宠物第一帧就自发甩一次，夹具必须先等 `idle` 再 `trigger`；② `pressCode` 按下 2s 有兜底自动松键，落进下一轮窗口会把爪子拉回静止位（假漂移 0.4px），夹具等过 2s；③ 真实鼠标移动会带 `lean` 而键帽不跟，C 组取「次小值」代表（红基线里次小值 1.0~4.0，远高于 0.25 阈值，不会掩盖回归）。
- **2026-12-05 v0.6.4 稳定性修复 Batch 2（头部横移接入，未发版）**：`dog-common.sample()` 本来就产出 `headDx = osc(headP,hz)·e·bodyDx·0.8`，柯基 `dxH` 也早就在用，**通用狗 `dxz` 漏了这一项**（头在 rig 之下已随身体平移，缺的只是相对身体的滞后）。两处最小改动：`ZERO_SHAKE` 补 `headDx: 0`、`dxz` 末尾 `+ shake.headDx`（带注释）。新增 `tools/v065_head_dx_check.js`（**82 项**）并注册。补丁 1（`313ae3f`）按复核意见落两条：**把采样间隔纳入判定**（每狗 H0：dt 12~22ms 且 n≥20，H2/H3 以 `sampleOk` 为前置，其余阈值 3~14 / >0.5 / ≤7.5 一个没动）、**H9 名称与实际挂载对象对齐**（改为「无甩毛配置的猫咪（挂载 sphynx）」）。实测：正常 82/82；`setFrameRate` 降到 25 → H0/H2/H3 按预期转红（corr 0.848 也不放行）；真实旧版本 `e852826` 红基线 **62/82**（只挂十只狗 H2/H3）。**逐条见 `docs/修复清单-改动说明.md` §三十三**。
- **2026-12-04~05 v0.6.4 稳定性修复 Batch 1（六只狗吐舌接共通状态机，未发版）**：金毛/萨摩耶/边牧/田园犬/贵宾/比熊的 `tongueOut/tongueBob` 接进 `feline-adapter.js` 的舌头渲染分支 —— 捕获 `tongueBase`、字符串级复位，狗分支 `opacity=tOut*0.9`、`translate(x, y+tOut*2+bob) scale(1, 0.35+tOut*0.65)`、销毁时 `_cleanup` 复位。新增 `tools/v064_tongue_check.js`（**56 项**）并注册。两轮复核加固（1.1 / 1.1.1）：整串严格数值匹配 + 校验 `scaleX`、`TONGUE_SAFE` 兜底常量与导出 `Object.freeze`、`[x,y,sx,sy].every(isFiniteNumber) && sx>0 && sy>0`、400 个 9 的溢出用例、`defineProperty` 让 `window.MRRFelineTongue` 不可写不可重配置。**逐条见 `docs/修复清单-改动说明.md` §三十二**。
- **2026-12-04 v0.6.3 发版（甩毛接身体摆动 + 耳尾分犬种，已发布）**：版本 0.6.1 → **0.6.3**（`package.json` 的 version 与 **description 里的版本号**、`package-lock.json` 两处、`latest.json` 同步），新增 `docs/release-notes-v0.6.3.md`，README 顶部置顶段与「下载」节换 v0.6.3（原 v0.6.1 段降为历史版本）。打包 `毛茸茸-v0.6.3-win64.zip`（**152,030,733 B** / sha256 `711f1885…a478`；解压 315 MB），复制成 ASCII 名 `dist\maorongrong-v0.6.3-win64.zip` 后跑 `release_check.py`：**回归 579 项全绿、sha256 校验一致、latest.json 草稿自动写入**；`release_push.py all` 发 Release **v0.6.3（非草稿）**，资产 `maorongrong-v0.6.3-win64.zip` 上传 201、digest 与本地一致。
  **本次踩到两个坑**：① `release_check.py` 的 `v050_sync_check` 会校验 **`package.json` 的 `description` 里带的版本号**（那条字符串写着 `（v0.6.1 …）`），只改 version 不改 description 会直接「发布前自检失败，终止发版」——第一次打包就因为这个白打了一次（包已生成、检查却停在这一条）；② `latest.json` 的 Contents API PUT 仍返回 404（老坑照旧），**必须随 git 推到 main 之后**再跑 `release_push.py latest`，否则远端 latest.json 还停在 0.6.1、更新检查会失效。
  另外本机 `github.com` 被 DNS 污染（解析到 `57.155.223.240`），git push 走真实 IP + Host 头才能通，详见 §12；API（api.github.com / uploads.github.com）不受影响，发版脚本可以正常跑。
- **2026-12-04 v0.6.3 十只狗甩毛接身体摆动（独立摆动组，只改行为，未发版）**：v0.6.2 只叠了 headRot/earL/earR/tailRot，身体没动。本轮把 bodyRot/bodyDx 接进 rig 自己的倾角体系——`rigTheta()` 变成 `lean*0.04 - sleepAmt*1.6 + shakeBodyRot`，rig 平移 x 变成 `lean + shakeBodyDx`，`rigPoint()` 与 `toRigPoint()` 同步（反变换先减 `lean + shakeBodyDx` 再反旋），所以身体摆起来爪子仍钉在键帽上。采样顺序前移到 `updatePawTargets()` 之前，用本帧的身体角；不这么改 10Hz 下爪子会慢一帧。
  另修一处连带问题：`pawNow` 原本按「屏幕坐标」做 k≈0.11/帧（约 145ms 时间常数）的慢插值，身体摆动时 rig 局部位置其实没变、只是屏幕位置在变，慢插值会把前腿拉成橡皮筋——甩毛期间（`bodySway` 判定）直接取目标、刚性跟随，不摆时恢复插值。
  十只狗按体量/体态给 `bodyDeg/bodyDx`：柴犬 5.8°/8px（屁股扭得最欢）、德牧 5.6/8、田园 5.6/8、金毛 5.4/8、边牧 5.2/7、哈士奇 5.0/7、澳牧 5.0/7、比熊 4.8/7、贵宾 4.6/6、萨摩耶 4.4/6（毛大量沉）。验收：`v036_check.js` **54/54**、28 套 **579 全绿**、十只逐帧 active→idle 正常归位、全部帧透明边缘零裁切（`getbbox` 都不触边）、柴犬/贵宾四态（idle/typing/happy/sleep）打字落键正常。交付图 `十只狗-v123-甩毛全身摆-a.png`/`-b.png`。**逐条见 `docs/修复清单-改动说明.md` §三十一**。
- **2026-12-04 v0.6.2 十只狗甩毛接耳尾动画（只改行为，未发版）**：甩毛状态机
  `src/renderer/adapters/dog-common.js` 一直存在（`update()` 输出 bodyRot/bodyDx/headRot/headDx/
  earL/earR/tailRot/tongueOut 增量，自带随机调度、打字/摸头/睡眠打断 + 300ms 平滑归零、`sin(πp)^1.5`
  包络保证两端精确归零），但**此前只有柯基 adapter 接入**，十只狗共用的
  `src/renderer/adapters/feline/feline-adapter.js` 里 `pose.shake()` 还只是「抖耳 18° + 随机歪头 12°」。
  本轮把 `MRRDogCommon` 接进 feline：新增 `ZERO_SHAKE` 常量、`const dogBehavior = def.shake ?
  MRRDogCommon.create(...) : null`（`onTrigger` 复用 `earTwitch = 10`，`destroy` 挂进 `this._cleanup`），
  每帧在 `updatePawTargets()` 之后采样 `shake`，只把 **headRot / earL / earR / tailRot** 四项增量叠到
  原有表达式上（左耳 `+shake.earL`、右耳 `-shake.earR`，与柯基同号，两耳同向甩），尾巴
  `rotate(wag + shake.tailRot)`；`pose.shake()` 改为先 `wakeUp()` 再 `dogBehavior.trigger(now)`，
  并新增 `shakeState()` 供抓帧脚本读状态。**`bodyRot`/`bodyDx` 显式置 0 不叠加**——feline 的 `{p}-rig`
  同时承担 lean 与睡觉倾角，爪子落点由 `rigPoint()`/`toRigPoint()` 按 `rigTheta()` 反算，叠身体摆动
  会让爪子和键帽错位；因此每只狗参数里把 `bodyDeg:0, bodyDx:0` 写明，不留悬空默认值。
  十只狗按耳形与尾形给差异参数（`earDeg/earLag` 走耳形软硬，`tailDeg` 走尾巴形态）：立耳幅度大回弹快
  （柴 10.0、哈 11.5、萨 8.5、德 13.0、田 10.5），垂耳滞后最长幅度收小（金 6.5/1.45、澳 8.0/1.30、
  贵 7.5/1.55），半折边牧居中 8.5/1.15，比熊圆耳团藏毛里 5.0/1.20 只作姿态；尾巴按形态收放
  （球尾柴 4.0 / 贵 4.5 / 比 3.5 防穿模，长羽尾金毛 11.0，长尾边牧 9.0，短尾澳牧 5.0）。猫（无 `def.shake`）
  走 `ZERO_SHAKE`，行为零变化。新增 `tools/shake_strip.js <adapter>` 抓甩毛连续帧（`_甩毛帧/<id>-shake-
  {base,00..09,after}.png`，760×1140 为 2× DPR，裁切坐标要乘 2），十只全部 active→idle 正常、after
  归位无残留；交付对比图 `十只狗-v122-甩毛耳尾-a.png`/`-b.png`。验收：`node --check` OK、
  `v036_check.js` **54/54**、28 套 **579 项全绿**。**逐条见 `docs/修复清单-改动说明.md` §三十**。
- **2026-12-04 v0.6.1 发版（十只狗重画 + 声明式宠物包，已发布）**：发版前按用户要求做动作绑定核验，
  核验中修掉一个真问题——比熊 happy 态球尾被身体吞掉（`{p}-tailg` 在 `bodyg` 之前，happy 抬头时身体
  盖住球），球心 (500,452) → (514,450)。核验结论：`tailRot` 只有柯基 adapter 消费，十只狗尾巴不参与
  摆动动画，尾巴改 fill 球不影响动作绑定；柴犬/贵宾/比熊/萨摩耶/哈士奇/德牧四态目视无穿模，白狗描边
  filter 四态都不裁边。版本 0.5.3 → **0.6.1**（package.json / package-lock.json / latest.json 同步），
  新增 `docs/release-notes-v0.6.1.md`，README 顶部与下载节换 v0.6.1，打包
  `毛茸茸-v0.6.1-win64.zip`（152028300 B / sha256 `02f2afff…c5ee0`），`release_check.py` 解包自检与
  28 套 579 项全绿后 `release_push.py` 发 Release `v0.6.1`。**逐条见 `docs/修复清单-改动说明.md` §二十九**。
- **2026-12-04 v0.6.1 十只狗按照片重画（只改外形，未发版）**：根因是 `tools/gen_dogs.py` 里
  十只狗共用猫的 `head_path()`（纯椭圆＝猫脸）、猫式 `muzzle()`（扁椭圆贴片当嘴套）、圆点堆当毛量，
  所以十只都是「换色的猫」。本批新增四个狗专用构件：`head_path_dog()`（上宽下窄、颊部外鼓、下颌宽平）、
  `muzzle_dog()`（圆角方形吻 + 投影 + 白鼻梁高光 + 大鼻头 + 宽 W 嘴线，可选吐舌）、
  `ears_triangle()`（短宽圆润三角立耳，参数用最终视觉值、函数内按 `HEAD_K` 反解）、
  `curl_tail()`（柴犬贴背卷尾）；`eyes()` 的 `brow` 可传 dict；`base_stage()` 支持 `head_d` /
  `muzzle_fn` / `ears_last`（大头团品种把耳朵画在毛团之后）。**十只狗一律不画猫胡须**（`whiskers=False`），
  这是「像猫」最明显的赃证。逐只按照片定色定形：柴犬短宽三角耳＋奶油豆豆眉＋卷尾；哈士奇灰帽＋
  正中白条＋冰蓝眼＋白吻；金毛长垂耳＋宽吻吐舌（**不画脖子上的骨头吊牌**）；萨摩耶厚毛领＋短三角耳；
  边牧黑白＋白鼻梁连白胸＋立耳吐舌；澳牧陨石灰＋两颊橙斑＋白条＋琥珀眼；德牧高立耳＋黑面罩
  （额带＋眼周＋鼻梁）＋黑马鞍背；田园犬宽脸＋竖耳＋张嘴笑；贵宾头顶髻＋厚垂耳＋短圆吻；
  比熊整颗头一团棉球＋短吻吐舌。断言同步：`v036_check.js` 的 C6 改成奶油浅眉（rx 12 < 眼睛 rx 15）、
  C7 改成「贴背卷尾（stroke 34 + 浅色尾尖）」，并新增 D1–D6（十只都走 `head_path_dog` / `muzzle_dog`、
  都无胡须、金毛无吊牌、earL/earR 节点齐、吐舌四只有 tongue 节点）。全量回归 **579 行断言全绿**。
  未发布，`package.json` 仍 0.5.3。对照图：`十只狗-v66-并列.png`（旧版 `十只狗-v52-并列.png`）。
- **2026-12-04 v0.6.1b 十只狗按反馈第二轮微调（只改外形，未发版）**：对着 `十只狗-v66-并列.png`
  提的 5 条，全部落在 `tools/gen_dogs.py`。①澳牧耳壳 `ear` 由 `#a35c2b` 改深灰 `#596065`（颊部橙斑
  保留，是照片依据）。②哈士奇额头白条顶部宽 36 → 18、整条收窄；`eyes()` 新增 `pupil_dx/pupil_dy`
  （瞳孔向鼻侧/下方偏移、高光跟瞳孔走），哈士奇 `pupil_dx=4, pupil_dy=3` + 大蓝眼 → 呆傻感；其余狗默认 0、
  行为不变。③边牧耳朵由 `ears_triangle` 改回上一版 `ears_semi`（半折耳，与 `十只狗-v52-并列.png` 对齐）。
  ④贵宾 `rx/ry 97/87`、body `.95/.90`、`head_d 97/87`、`leg_w 43`；比熊 `rx/ry 110/100`、body `1.06/.90`、
  `head_d 110/100`、`leg_w 45`；比熊 `face()` 改为 12 团外圈起伏 + `r108` 主球 + 两耳团 `r52`，棉球头更大更蓬。
  ⑤`fade_defs()` 的 `armBodyStroke` 渐变下移到 y368–472 并加 `.45 → .35` 停靠点、`armEdgeStroke` 改
  `.34 → 0 / .52 → .9`，肩线描边不再越过胸口，前臂与身体接缝消失。收尾修两处：`back_paws()` 加 `dx`
  参数（贵宾 16 / 比熊 10，后爪不再探出收窄后的身体轮廓）、比熊新增 `hind` 近体色 `#f4f1ea`（避免灰爪
  在纯白身体上读成阴影块）。断言 54/54、全量回归 **579 行全绿**。新对照图 `十只狗-v76-并列.png`。
- **2026-12-04 v0.6.1g 贵宾头髻 / 球尾 / 柴犬卷尾（只改外形，未发版）**：三条编号意见。
  ①贵宾头髻从 3 颗加到 10 颗（中心 r46 + 顶部三颗小卷 + 左右各两级递减到 r20，最外压到
  x=232/448 撑出两侧）。②贵宾、比熊尾巴从 `stroke 24~28` 的一笔弧线改成 `fluff_ball()` 球
  （贵宾 r41/8 瓣、比熊 r40/8 瓣，比熊垫 base2 描边层）。③柴犬尾巴「像猴子」→ 也改 `fluff_ball()`
  团（r45/7 瓣 + 奶油月牙卷芯）；**带状 + 余弦毛瓣的 `scallop_tail()` 怎么调都像短手臂，勿再走**，
  `curl_tail()` 保留但柴犬不调用。C7 断言口径随之改（旧版绑死 `M 452 490`+stroke 34）。
  断言 54/54、全量回归 **579 行全绿**。对照图 `十只狗-v116-白底并列.png`。
  **续改 v0.6.1h**：柴犬卷球再上移外移一档（球心 500,418 / r52 / 8 瓣），卷芯月牙跟着平移；对照图 `十只狗-v119-白底并列.png`。
- **2026-12-04 v0.6.1f 德牧 / 哈士奇耳朵加高（只改外形，未发版）**：`ears_triangle()` 只动 `h`，
  哈士奇 76 → 118、德牧 100 → 126（`w/spread/root_y/tilt` 不动，耳宽不变、耳形更尖）。
  哈士奇那档试过 102（仍贴头）、128（偏假），取 118。C22 画布顶余量仍过。
  断言 54/54、全量回归 **579 行全绿**。对照图 `十只狗-v105-白底并列.png`。
- **2026-12-04 v0.6.1e 比熊 / 萨摩耶白底描边（只改外形，未发版）**：用户说「白底根本看不清」。
  `stage_open()` 新增 `outline` 参数：对合成后的 alpha 做 `feMorphology dilate 2.4` + `feFlood #a8a094`
  + `feComposite in` 裁外圈 + `feMerge` 压回原图，`filter` 挂 `{p}-rig`；**内部交叠处不留线**，
  缩到实际桌面尺寸仍是实边。走过的两条死路：逐形状 `stroke`（毛团变线稿）、`drop-shadow`（缩放后糊成雾）。
  连带补可读性：`edge` → `#cdc6b8`、新增 `legEdge`（腿上实色线 + 渐变收 3.0）、新增 `pawEdge`
  （爪边 1.8）、萨摩耶 `head_fluff` 去掉 `opacity=".95"`。其余八只与猫零改动。
  断言 54/54、全量回归 **579 行全绿**。对照图 `十只狗-v100-白底并列.png`、`十只狗-v100-白黑底对照.png`。
- **2026-12-04 v0.6.1d 前腿收细（只改外形，未发版）**：用户选「接受接缝、把前腿画细一点」。
  `tools/gen_dogs.py` 里十只狗的 `leg_w` 统一收两成：40→32（柴犬/哈士奇/德牧/田园）、42→34
  （金毛/澳牧）、44→35（萨摩耶）、38→30（边牧）、43→34（贵宾）、45→36（比熊），默认值 38→30；
  爪径跟着收：`paw_rx/ry 27/18 → 24/16`、比熊 `28/19 → 25/17`。腿变窄后同一条边界不再像「板子贴胸口」，
  接缝仍在（用户已接受）。`v036_check.js` 的 C10 口径同步（柴犬 edge `stroke-width` 47 → 39 = 32+7）。
  断言 54/54、全量回归 **579 行全绿**。对照图 `十只狗-v91-并列.png`。
- **2026-12-04 v0.6.1c 澳牧橙斑收敛（只改外形，未发版）**：澳牧 `copper` 颊斑从
  `ellipse rx28 ry56 @cy222`（几乎半张脸、正对耳垂）收到 `rx14 ry19 @cy256`，opacity `.9 → .8`，
  落位在耳垂下方的脸颊外侧，只留一小块橙。**前腿那条改动已整条回退**：v0.6.1c 里试过把臂色换成
  `mix(belly, base, .30)` + 淡入区拉到 y336–468，用户反馈「接缝比上一版更明显」，`tools/gen_dogs.py`
  已用 `git checkout 9c191ff --` 恢复到 v0.6.1b 的 `fade_defs()` 口径（`armBodyStroke` y368–472 带
  `.45 → .35`，`armEdgeStroke` `.34 → 0 / .52 → .9`，臂色仍是 `pal['arm']`）。断言 54/54、全量回归
  **579 行全绿**。对照图 `十只狗-v89-并列.png`。
- **2026-12-04 v0.6.0 Batch 6（示例包 + 安装期体检 + 缩略图，未发版，收尾批）**：
  新增 `examples/pet-package-fox-demo/`（manifest.json / pet.svg / animations.json / behaviors.json /
  preview.svg / README.md，六个数据文件、无代码，能直接压成 `.mrpet`；小狐狸会呼吸、眨眼、跟打字、
  待久会睡）。**安装期体检**：`pet-package-manager.js` 加 `_checkDeclarativeResources()`，
  在 `loadManifestFile` 之后跑，复用 `MRRSvg.precheck` / `animation-schema` / `behavior-schema`：
  外观 SVG 安全粗筛、动画格式与「manifest 声明的名字必须存在」、行为格式与「状态引用的动画必须已定义」，
  任一不过直接拒装、临时目录清掉、同 id 旧包不受影响。**缩略图**：`readPreview(id)` 读
  `preview.entry`（svg/png/jpg/webp ≤256KB，SVG 过 precheck）返回 **data URL**，`petInfo()` 随
  `pet:list` 下发，`settings.js thumbOf()` 接受宠物对象、有预览就用、否则回落内置品种图。
  新增 `tools/v060_install_check.js` 35 项；`v060_declarative_adapter_check.js` 扩到 48 项
  （示例包原文件走真 PetHost 端到端）。文档：README / 宠物包规范（§2.4 新增）/ architecture 三份 /
  修复清单 §二十。全量回归 **28 套 573 行断言全绿**。未发布，`package.json` 仍 0.5.3。
  本批没做：设置页 2 列网格导致第三方卡单独一行；示例包是否随绿色版分发。

- **2026-12-03 v0.6.0 Batch 5（声明式适配器 + 动态容器，未发版）**：新增
  `src/renderer/adapters/declarative/declarative-svg-adapter.js`（注册 `MRRAdapters['declarative-svg']`，
  自建并自摘动态 `.pet-stage`、清洗→场景→动画→行为一条链装配、`update` 先行为后动画、失败抛错走回滚）；
  `animation-source.js` 加 `DeclarativeSvgSource`，`createSource('declarative', adapter)`。
  **PetHost**：容器按 `Adapter.containerId` / `createContainer()` 二选一；`onPetLoad` 接收
  `appearance/animations/behaviorTree` 三件套；这四个包字段改为装载成功后才写回（避免坏包污染回滚）；
  失败时摘掉提前建好的动态容器；演示撞上装载时排队补跑。
  `index.html` 在动画/行为引擎之后挂适配器脚本。新增 `tools/v060_declarative_adapter_check.js` 31 项；
  `v040_demo_check.js` 改成等装配就绪 + 2 秒内取最大值（原固定等待本就偶发假失败）。
  全量回归 **27 套 572 行断言全绿**。未发布，`package.json` 仍 0.5.3。本批没做：
  第三方卡片缩略图、`examples/pet-package-fox-demo/`、`precheck()` 调用点、architecture 文档更新。

- **2026-12-03 v0.6.0 Batch 4（声明式行为状态机，未发版）**：新增
  `src/shared/behavior-schema.js`（behaviors.json 格式 v1：`initial` / `states[].animation` /
  `timeout{afterMs,to}` / `once+next` / `transitions[].from|on|match|to|cooldownMs`）、
  `src/renderer/adapters/declarative/behavior-engine.js`（`BehaviorEngine`：事件转移、精确 from 优先、
  冷却、超时、一次性动画播完回 next），`tools/validate_behavior.js`。
  **读盘**：`PetPackageManager.readBehaviorTree(id)`（≤64 KB、越界/坏 JSON/缺 states 返错），
  `main.js petBehaviorTree()` 接入 6 处 PET_LOAD（原 `behaviors` 原生参数通道不动）。
  新增 `tools/v060_behavior_check.js` 79 项。全量回归 **26 套 571 行断言全绿**。
  未发布，`package.json` 仍 0.5.3。本批没做：DeclarativeSvgSource / PetHost 接入（Batch 5）、
  `examples/pet-package-fox-demo/`（Batch 6）。

- **2026-12-03 v0.6.0 Batch 3（动画格式 + 动画引擎，未发版）**：新增
  `src/shared/animation-schema.js`（animations.json 格式 v1 的唯一定义：`durationMs` / `loop` /
  `tracks[].part` / `pivot` / `keyframes[].at` 0–1 / `easing`，六个变换属性，属性级覆盖）、
  `src/renderer/adapters/declarative/animation-engine.js`（`AnimationEngine`，接口对齐 AnimationSource，
  帧循环复用现有 AnimationScheduler，不自己开 rAF）、`defaults.js`、`tools/validate_animation.js`。
  **读盘**：`PetPackageManager.readAnimations(id)`（按 entry 去重合并、256 KB、越界/坏 JSON 返错），
  `main.js petAnimations()` 接入 6 处 PET_LOAD。新增 `tools/v060_animation_check.js` 87 项。
  全量回归 **25 套 570 行断言全绿**。未发布，`package.json` 仍 0.5.3。
  本批没做：DeclarativeSvgSource / PetHost 接入（Batch 5）、行为引擎（Batch 4）、
  `examples/pet-package-fox-demo/`、文字动画。

- **2026-12-03 v0.6.0 Batch 2（SVG 清洗 + 场景 + 资源上限，未发版）**：新增
  `src/shared/declarative-limits.js`（2 MB / 5000 节点 / d 100 KB / 100 部位 / 32 层 / 256 KB 动画 / 64 条）、
  `svg-sanitizer.js`（两遍式：拒绝扫描 + 白名单重建，不含 text/tspan）、
  `transform-controller.js`、`svg-scene.js`（`SvgScene` 按 `data-part` 建索引，自建舞台 vs 外部容器分开处理）。
  **传输**：SVG 文本随 `PET_LOAD` 下发，主进程新增 `PetPackageManager.readAppearance(id)`（非声明式返回 null，
  越界/非文件/超 2 MB/读失败返回 `{ok:false,error}`），`main.js` 加 `petAppearance()` 并接入 6 处载荷。
  `index.html` 挂 4 个新脚本。新增 `tools/v060_svg_sanitizer_check.js` 46 项并加进 `release_check.py`。
  全量回归 **24 套 569 行断言全绿**。未发布，`package.json` 仍 0.5.3。
  本批没做：动态容器接 PetHost（Batch 5）、动画/行为引擎（Batch 3–4）、`precheck()` 还没有调用点。

- **2026-12-03 v0.6.0 Batch 1（Schema v3，未发版）**：`CURRENT_SCHEMA_VERSION` 2 → 3，
  新增 v2→v3 迁移；`KNOWN_ADAPTERS` 加 `declarative-svg`；`species` 放开受限字符串
  （官方仍 cat/dog，其余归「第三方」栏）；`KNOWN_ANIMATIONS` 加 `shake`，自定义名仍拒；
  声明式包的 appearance/viewBox/animations.entry/behaviors.entry 缺一即 error。
  **分栏**：`main.js petSpecies()` 与 `settings.js speciesOf()` 三分类，`SPECIES` 加第三张卡
  （`speciesOther` 五语）；外观页花色区对非猫隐藏。
  新增 `tools/v060_schema_check.js` 51 项；同步改 v039（版本 3）、v033（3 张卡/9 个按钮）、v041（nonCat）。
  全量回归 **23 套 568 行断言全绿**。未发布，package.json 仍 0.5.3。
  本批没做：SVG 渲染、动画引擎、行为引擎、动态容器（Batch 2–5）。

- **2026-12-03 文档对齐（P3，未发版）**：`docs/修复清单-改动说明.md` 顶部版本改 v0.5.3 / 2026-12-03，
  新增 §十四 专记 v0.5.3 卸载登记补丁（含发版信息、与 v0.5.2 的边界、验证范围说明），
  §十三 恢复为 v0.5.2 五项并标「历史」；提交 `5c32ad7`。
  §十四 里明确写了「22 套 567 项是本地实跑，仓库无 CI，不等同独立实机验收」。

- **2026-12-03 v0.5.3 发版（卸载登记补丁）**：版本 0.5.2 → **0.5.3**，`description` 改「v0.5.3 卸载登记补丁」；
  README 顶部与下载节换 v0.5.3 / `maorongrong-v0.5.3-win64.zip`，v0.5.2 降为历史版本；
  新增 `docs/release-notes-v0.5.3.md`。打包 `py tools/build_portable.py --zip`，
  `py tools/release_check.py` 22 套 567 项全绿后 `py tools/release_push.py` 发 Release `v0.5.3`。
  **结果**：commit `fcad893` 已推 main，tag `v0.5.3` 已推；Release 非 draft，
  资产 `maorongrong-v0.5.3-win64.zip`（151980991 B / sha256 `4ec332d3…68de` / uploaded），
  buildSha `b3d76f9f…c05`；远端 `latest.json` 返回 `0.5.3`。
  推送时 GitHub 443 又抖了几轮（`Empty reply` / `Could not connect`），重试后成功。

- **2026-12-03 v0.5.2 补丁：卸载写盘失败不再假报成功**：`uninstall()` 检查 `saveInstalled()` 返回值，
  失败返回 `{ ok:false, removed:true, reason:'登记文件写入失败' }`，设置页用新五语文案 `petUninstallPartial`
  提示「宠物文件已删除，但登记清理失败，下次启动会自动修正」。`loadInstalled()` 增加读侧兜底：
  剔除 `source:'user'` 但目录已不存在的登记并重新落盘，写盘失败过一次也不会留下幽灵记录。
  `v051_mrpet_check` 扩到 **44 passed**（新增：卸载非激活宠物、EPERM 写盘失败、内存清理、读侧剔除）。
  文档顶部测试摘要统一为 **22 套 567 项**（§一–§十 的 564 项标注为 0.5.0 历史数字）。

- **2026-12-02 v0.5.2 审查收口（5 条）+ 发版**：①`resetSettings()` 保存 `prev` 后调 `applyRuntimeEffects(prev)`，
  恢复默认的透明度 / 置顶 / 躲位 / 降频 / OBS / 控制面 / 快捷键 / 自启全部同步（`v051_undo_check` 14 passed，
  实测 `getOpacity()` 从 0.5 回 1.0）；②更新器 `copyFileAtomic()`（`.mr-tmp` + rename），tx.json 记原文件 `size`，
  `recoverTx` 只认大小一致的备份，`begin` 阶段半截备份直接丢弃、`replace` 阶段报错不覆盖
  （`v051_updater_recover_check` 22 passed，新增 E/F 两场）；③`uninstall()` 改为「删目录 → 清登记 → 算新 activeId →
  先 `saveInstalled()` → 再 `scan()`」，登记不再被旧 json 复活（`v051_mrpet_check` 31 passed，含重启复扫）；
  ④`installPackage()` 加 `finally` 清 `.install-*`，`scan()` 新增 `_cleanStaleTemps()` 清 1 小时以上遗留；
  ⑤`docs/修复清单-改动说明.md` 标题/版本/日期改 v0.5.2 并补 §十三，README 同步。
  版本 0.5.1 → **0.5.2**，重新打包发 Release。
  **结果**：commit `6524e8f` 已推 main，tag `v0.5.2` 已推；Release 非 draft，
  资产 `maorongrong-v0.5.2-win64.zip`（151980227 B / sha256 `214536e1…f25c` / uploaded），
  buildSha `f6694008…c1`；远端 `latest.json` 已返回 `0.5.2`；22 套回归 567 项全绿，
  新增用例 `v051_updater_recover_check 22` / `v051_mrpet_check 31` / `v051_undo_check 14` 全过。

- **2026-12-02 v0.5.1 发版**：三批外部审查（Electron 45 / `.mrpet` 安装卸载 / 行为数据化）合并发版，
  多宠物调度按用户要求暂不做。`package.json` 0.5.0 → **0.5.1**，`description` 改「v0.5.1 行为数据化与第三方宠物包」；
  README 顶部「当前源码 / 已发布」与下载节换 v0.5.1 / `maorongrong-v0.5.1-win64.zip`，v0.5.0 降为历史版本。
  打包 `py tools/build_portable.py --zip` → `dist/毛茸茸-v0.5.1-win64.zip`，`py tools/release_check.py` 全量回归通过后
  `py tools/release_push.py all` 推 `latest.json` + 建 Release `v0.5.1` + 上传整包。sha256 / buildSha 见 `latest.json`。
  **结果**：`057f676` 已推 main（连带补推了 `9ffd287`），tag `v0.5.1` 已推；Release 非 draft，
  资产 `maorongrong-v0.5.1-win64.zip`（151978897 B / sha256 `a8dd51ee…0a85` / state uploaded），
  buildSha `e39d080e…a595`；远端 `latest.json` 已返回 `0.5.1`。回归 22 套 **567 项断言**全绿。

- **2026-12-02 外部审查第三批（Electron 升级 + `.mrpet` 安装 + 行为数据化已落地，多宠物调度不做）**
  ①**Electron 30 → 45.6.0**（Chrome 156 / Node 24.23 / ABI 150）：`package.json` 的 `electron` 升 `^45.6.0`；
  `uiohook-napi` 是 N-API 预编译，跨版本直接可用（探针 `uiohook=loaded`）。
  升级期间修了 3 处**测试适配**（非产品代码）：`v042` C16 改 `downloadUpdatePackage + verifyFileInfo`、
  C18 的 `app.relaunch` 断言限定在 `autoCheckUpdate` 段；`v049` 文件头加
  `disable-features=CalculateNativeWinOcclusion`（Chromium 156 会把完全离屏窗口判为遮挡、暂停 rAF，
  只影响测试离屏窗口，正常在屏窗口不受影响）；5 个 `v051_*` 脚本补 EPIPE 防护头。
  回归：`v031 15/15`、`v031_privacy 7/7`、`v032 34/34`、`v033 28/28`、`v034 42/42`、`v035 89/89`、
  `v036 48/48`、`v040_ux 24/24`、`v041 20/20`、`v042 25/25`、`v043 19/19`、`v044 35/35`、`v045 35/35`、
  `v046 43/43`、`v047 24/24`、`v048 25/25`、`v049 39/39`、`v050_kb 1374/1374`、`v051_undo 10/10`。
  ②**`.mrpet` 第三方宠物包安装/卸载**：`PetPackageManager` 新增 `userPetsDir = <userData>/pets`，
  `scan()` 在内置之后扫用户目录（同 id 以内置为准，第三方不能顶替官方）；`installPackage(zipPath)`
  用 `adm-zip` 列条目 → 拒绝绝对路径/`..`/反斜杠/符号链接、条目 ≤ 300、单文件 ≤ 32 MB、总解压 ≤ 96 MB →
  解到 `pets/.install-<rand>` → `loadManifestFile` 校验 → rename 成 `pets/<id>`（升级先挪 `.old-<ts>`，
  失败回滚）→ 重新 scan；`uninstall(id)` 只允许 `source:'user'`，删目录 + 摘登记 + 激活回退。
  IPC：`pet:install`（主进程弹 `showOpenDialog`，过滤 `.mrpet/.zip`）/ `pet:uninstall`；preload
  `installPet/uninstallPet`；设置页「宠物包」段有安装按钮 + 已装包列表（卸载需确认），五语文案齐。
  打包脚本 `build_portable.py` 的 `RUNTIME_MODULES` 加入 `adm-zip`，裁剪后的 `package.json` 也带上它。
  验证 `tools/v051_mrpet_check.js` → **24 passed**：合法安装/资源落地/登记 `source:'user'`/同 id 升级替换、
  内置 id 冲突拒绝、路径穿越拒绝、缺 manifest 拒绝、卸载与激活回退、通道与五语接线静态检查。
  ③**行为数据化**：新增 `src/shared/behavior-params.js`（`DEFAULTS` + `normalize` + `pick`，主进程/渲染层共用）。
  `PetPackageManager.readBehaviors(id)` 读 `manifest.behaviors.entry`（默认 `behaviors/default.json`），
  校验在宠物目录内、≤64 KB、JSON 可解析，然后归一化；缺失/坏数据/越界一律回落内置默认。
  `pet:load` 的 6 个发送点都带上 `behaviors`；`pet-host` 透传给 adapter；`cat` / `corgi` / `feline`
  （覆盖全部 16 只猫狗）的眨眼间隔、闭眼时长、待机间隔、舔毛概率/检查间隔/时长/休息、打字注视时间
  全部改为读参数，写死的 `2200 + rand 3200`、`Math.random() < 0.6` 等已删除。
  验证 `tools/v051_behavior_check.js` → **22 passed**（归一化/夹取/脏数据/越界 entry/超大文件/坏 JSON/
  接线静态检查），`tools/v051_behavior_e2e_check.js` → **6 passed**（离屏真渲染灌入 300ms 眨眼参数，
  3 秒内实测 ≥6 次眨眼，默认节奏最多 1 次）；`v051_mrpet_check` 补到 **25 passed**（第三方包装进去的
  节奏 333/1111-2222 能被读到）。
  ④**多宠物调度**：用户明确本轮不做。

- **2026-12-02 外部审查第二批（5 项）落地，仍未升版本（0.5.0）**
  ①**流式下载**：新 `src/main/net-download.js`（`streamDownload`），边收边写 `.part` 边算 sha256，
  声明了 size 就在超量瞬间掐断；`main.js` 的 `downloadUpdatePackage()` 校验通过才 rename，任何一步失败删 `.part`。
  手动检查更新与自动更新共用；清单 JSON 仍走 `httpsGetBuffer`，但加了 2 MB 上限。
  验证 `tools/v051_stream_check.js`（子进程当 Release 服务器）→ **14 passed**：sha/字节/进度/302 跟随/超量掐断/断线/非 https 拒绝，
  **40 MB 包峰值 < 包体一半**（老写法是 ≥ 整包 + 复制）；另用真 GitHub raw 链路过了一次（440 B，哈希一致）。
  ②**控制面去 `?token=`**：只认 `X-MR-Token` 头与 `Authorization: Bearer`，query 一律不看；
  设置页自检从「浏览器直开 URL」改成 `curl -H "X-MR-Token: …" …/v1/ping`（新增五语 `controlProbeTip`）；
  README / HANDOFF 同步。验证 `v049_check` → **39 passed**（新增「只带 ?token= 401」「Bearer 200」「源码与设置页不再出现 ?token=」）。
  顺带修掉一个真 bug：`applyRuntimeEffects` 原来只在开关/端口变化时重建控制面，**改令牌不重启** →
  现在令牌变化也重建；`syncControlServer()` 加签名（开关|端口|令牌），签名没变就不 stop+listen
  （以前改个透明度都要重启一次服务，长跑时端口反复占用）。
  ③**installed-pets 原子写**：`saveInstalled()` 改 `tmp + rename`，失败返回 `false` 并清掉 tmp，
  旧文件原封不动（以前半截 JSON 会被读成「损坏 → 空数据」，等于把已登记宠物清零）。
  ④**崩溃分级**：新 `src/main/crash-policy.js`（纯函数）。单次偶发异常照旧记日志继续；
  `ENOMEM/ENOSPC/EIO/ERR_MEMORY_ALLOCATION_FAILED`、栈溢出，或 **10 分钟内第 5 次** →
  自动重启一次（`MR_CRASH_RESTARTED=1` 防死循环），再崩就退出；不再一律静默。
  ⑤**长跑/泄漏**：新 `tools/v051_soak_check.js`，真主进程跑 180 秒：每 150ms 改一次设置（共 1115 次）、
  每 10 次一个姿态、每 20 次打一次控制面（55 次全 200）→ **7 passed**：
  窗口数不变、RSS 峰值 **+6.1 MB**、heap **+3.9 MB**、external **0**、活动句柄 **7**、error.log 无分级记录。
  回归：`v051_undo_check` 10/10、`v050_kb_check` 1374/1374、`v049_check` 39/39、`v048_check` 25/25、
  `v031_check` 15/15、`v032_check` 34/34、`v050_sync_check` 17/17、`v051_stream_check` 14/14、
  `v051_updater_recover_check` 15/15、`v051_durability_check` 17/17。
  未做（第三批）：Electron 30→45、`.mrpet` 第三方安装、行为数据化、多宠物调度。

- **2026-12-01 外部审查第一批（P0/P1 四项）落地，未升版本（仍 0.5.0）**
  ①**版本同步**：`README.md` 顶部改「当前源码 / 已发布：v0.5.0」，补 v0.5.0 发布段（本地控制面 / 抬头姿态 / 设置页赞助 / 撤销与保存修复），
  v0.4.5 降为历史版本；下载节换成 `maorongrong-v0.5.0-win64.zip`。验证 `node tools/v050_sync_check.js` → **17 passed**。
  ②**撤销 = 回退整次修改**（用户拍板口径）：真凶是 `applySettings()` 先合并再存盘，快照=新值。改为
  `prev → next` 归一化后只算**真正变了的键**做 patch，`saveSettings(patch)` 成功才提交；新增 `saveSettingsSilent()`
  （原子写不压栈，供 token 这类非用户改动）；副作用全部抽进 `applyRuntimeEffects(prev)`，`undoSettings()` 撤销时
  连透明度/置顶/全屏/帧率/快捷键/控制面一起退；`resetSettings()` 检查写盘失败返回 `{ok:false,reason:'disk'}`；
  IPC 由 `on` 改 `handle` + preload 改 `invoke`，设置页弹 `saveFailed`（五语）。验证 `tools/v051_undo_check.js`
  （隔离配置起真主进程+设置窗）→ **10 passed**：改 100→120→撤销回 100、两项整次回退、栈空 `ok:false`。
  ③**更新器中断恢复**：`updater.js` 加事务日志 `tx.json`（`begin/replace/commit` 三态，tmp+rename 写），
  `applyUpdate` 先计划再备份再写再 commit；`recoverStale()` 先救旧格式 `.-update-backup`，再按 `tx.json` 回滚，
  回滚失败写 `update-recovered.log` 并**保留现场**；`rollback()` 安全化（无 bak ≠ 乱删）。
  验证 `tools/v051_updater_recover_check.js` → **15 passed**（崩在 replace / 崩在 begin / 已 commit / 正常更新）。
  ④**Manifest v1→v2 空 capabilities**：`pet-schema.js` 去掉 `capabilities.length > 0`（保留逐项白名单），
  `docs/宠物包规范.md` + `docs/architecture/manifest-v1.md` 口径同步为「允许空数组 = 不订阅输入事件」；
  消费者 `pet-host.js` 用 `includes()` 门控，空数组即全拒，无副作用。
  回归：`v049_check` **36/36**（C11-9 断言随 `saveSettingsSilent` 更新）、`v050_kb_check` **1374/1374**、
  `v031_check` **15/15**、`v032_check` **34/34**、`v048_check` **25/25**、`v050_sync_check` 17/17。
  未做（留第二/三批）：Electron 30→45、`.mrpet` 第三方安装、流式下载、去 `?token=`、installed-pets 原子写、
  异常退出分级、长跑/泄漏测试。电子升级属独立分支，不能和这批混。

- **2026-12-01 第二批：修复清单 P1/P2/P3 全落地 + mr-dsh 插件 + 宣传片缺口补录**
  ① 修复清单 15 项（P1 四项 / P2 八项 / P3 三项）全部改完，逐条"清单说法→实际改法→文件→验证"见
  `docs/修复清单-改动说明.md`。要点：`updater.js` 全文重写（事务目录 `.update-tx-*` + 全量 `rollback()` +
  旧进程 `waitForExit` 拒绝覆盖 + `recoverStale`）；`input-manager` 补 `downKeys/downButtons` 配对与
  `flushPressed`；`control-server` 换 128 位 token + 启动状态机 + 413 drain；`pet-runtime` 装载失败回 `unloaded`；
  `obs-source` 加生命周期代次；两个 watch 脚本幂等 `onDown` + 带 pid 的临时脚本 + stop 时清理；
  `saveSettings/undoSettings` 改"先原子落盘后提交"；`pet-schema` 只拒整段 `..` + `resolveInside` 防逃逸；
  `event-types` 加 `validateRules`；`build-info` 收紧 hash/版本 + 原子写 + 返回 reason；
  `animation-source` 修按键配对 + once 定时器；`dog-common` 删死参；新增 `tools/v050_kb_check.js`（1374 项）
  与 `tools/v050_sync_check.js`（17 项）；版本升 **0.5.0**（`latest.json` 仍是线上 0.4.5 不动）。
  回归：**22 套 564 项全绿**（原先红的 `v045 E4` 已修——两个新脚本的 EPIPE 防护头压到 shebang 前面了）。
  ② `mr-dsh` 插件（**独立仓库 `C:\Users\apple\dsh-plugins\mr-dsh`**，git 已 init、首提交 `40c538c`；
  主仓不再保留副本，`tools/mr-dsh/` 已于 2026-12-01 删除，备份 `dsh-plugins\backups\desktop-cat-tools-mr-dsh-20261201.zip`）：
  `index.js` / `package.json` / `README.md` / `selftest.mjs` / `LICENSE` / `.gitignore`：ESM Cordis
  插件，零依赖，只 `ctx.on('session/event')`。映射 `turn/start`→confirm 3s、`tool/call`（改文件类）→groom 4s、
  其它→typing 4s、`tool/result` 报错→pet 1.2s、`approval/asked`→confirm 8s + purr 3s、`turn/end`
  完成→pet 3s / 未完成→sleep 30s、空闲 5 分钟→sleep 30s。去重 key 是 `kind:action:ms`（避免 approval 的
  confirm(8s) 被 turn/start 的 confirm(3s) 吃掉）。配置可走 `config` 或 `MR_URL`/`MR_TOKEN` 环境变量。
  **已装进用户 `C:\Users\apple\.dsh\profiles\desktop`**（2026-12-01，**已验收挂载成功**）：junction
  `node_modules\mr-dsh → C:\Users\apple\dsh-plugins\mr-dsh`，`cordis.patch.yml` 末尾一条 **`insert:` 块**
  （含 `id: mr-dsh` + url/token/dedupeMs/idleSleepMs），备份 `cordis.patch.yml.bak-20261201-pre-mr-dsh`。
  ⚠️ 装法踩过一次坑：patch 层是"按 id 改已有条目"的层，最初直接写 `- id: mr-dsh` 属于**找不到目标 → 警告后跳过**，
  看着加了其实没挂；正确写法是 `- insert: [...]`（官方 schema `includePatch` 原文：*An insert appends entries…Unknown
  targets and non-insert patches without a nonempty id are warned and skipped*）。改成 `insert` 后**无需重启**，
  profile 是 `patchReload: live`，保存即热重载——03:31:12 落盘、03:36:15 探针收到首个
  `POST /v1/cmd {"action":"sleep","ms":30000}`，即插件 apply 已跑、空闲定时器已触发。
  没写进 `package.json` 的 bundles；回滚 = 删 `insert` 块 + 删 junction。
  **2026-12-01 10:02 二次验收（控制面已开）**：毛茸茸由桌面快捷方式拉起（dev 版，port 27422 监听，令牌
  `85c4c08e…`），patch 里 `insert` 的 `token` 已填该值；临时把 url 改到探针 27423 + `idleSleepMs: 15000`
  验证热重载 → 收到 `27423:POST /v1/cmd token=85c4c… {"action":"sleep","ms":30000}`，随即还原
  （`url` 回 27422、`idleSleepMs` 回 300000、令牌保留，备份 `cordis.patch.yml.bak-20261201-pre-verify2`）。
  注意：令牌在「控制面关→开」时会重新生成，换了就同步改 patch 里的 `token`（或改用 `MR_TOKEN` 环境变量）。
  ⑥ **Codex 桌面版适配器（2026-12-01，离线验收通过）**：`C:\Users\apple\dsh-plugins\mr-codex\mr_notify.py`
  + `README.md`。Codex（`OpenAI.Codex` 26.1120.50957）的 `config.toml` 原生带
  `notify = [codex-computer-use.exe, turn-ended]`，回合结束会执行并把 JSON 追加为参数；本脚本接管这一位置，
  `agent-turn-complete`→confirm 3s、`approval`→confirm 8s、报错→pet 1.2s、其它→typing 3s，
  鉴权走 `X-MR-Token`（`token.txt` 或 `MR_TOKEN`），并把原 JSON 透传给原 cua 命令（`MR_PASSTHROUGH` 竖线写法）。
  7 个用例（含控制面未开 exit 0、透传完整 JSON）全过。**2026-12-01 10:03 已改用户 `~\.codex\config.toml`**
  （`notify` 指向 `python.exe` + `mr_notify.py`，原值注释保留在上一行，备份 `config.toml.bak-20261201-pre-notify`），
  并写了用户级环境变量 `MR_PASSTHROUGH=…codex-computer-use.exe|turn-ended`；拿真控制面跑了一次 `agent-turn-complete`
  → `POST confirm 3000` 返回 200，猫当场抬头。Codex 需重启一次才重新读 config 与环境变量。
  WorkBuddy 走 MCP 方案（无生命周期钩子）；豆包客户端封闭、不做。
  ⑦ **WorkBuddy MCP 接入（2026-12-01）**：`~\.workbuddy\mcp.json` 加 `mr-pet` server（WorkBuddy 自带
  node `22.22.2-6` 跑 `tools\mr-mcp\server.js`，env 只放 `MR_URL`），备份 `mcp.json.bak-20261201-pre-mrpet`；
  用 WorkBuddy 的 node 实跑 MCP 握手 → `initialize` 通过、`tools/list` 返回 7 个工具。令牌放
  `tools\mr-mcp\config.json`（已建模板 `{"url":…,"token":""}`），换令牌只改这个文件。
  **需要用户重启 WorkBuddy 才加载**；控制面没开时工具调用会报"控制面未打开"，属预期。
  **2026-12-01 10:03 复查**：WorkBuddy 已重启（09:53:58），但 `mcp-tool-list.json` 里仍无 `mr_*` 工具、
  日志里也没出现 `mr-pet` —— 它从没尝试连接这个新 server。`mcp-approvals.json` 是 `sha256::serverName →
  毫秒时间戳` 的白名单（算法拿 eac/earshot 试过 json/排序 json/名字三种都对不上，是带盐的，不能手写），
  所以卡在**授权闸**上：需要在 WorkBuddy 的 MCP/连接器设置里对这个自定义 server 点一次允许。
  server 本身没问题：用 WorkBuddy 自带 node 跑 `tools\mr-mcp\e2e.js` → `mr_actions/mr_pet/mr_state` 全通（E2E PASS），
  猫当场有反应。
  令牌目前留空（控制面默认关），要让猫跟着动起来需在设置页打开「窗口 → 控制面」并复制令牌填进 config。
  ③ 宣传片缺口：R16 加 `whiteEdge:false` 重录（6.68s）；新录 R20 设置页缩放滑杆（7.12s）；
  R17 改两拍 9.00s（前 4s 真实托盘菜单**原图裁剪放大、不重绘**，后 5s 直接接 R20）；
  R02 改"干净桌面"版——7 只在屏外窗口真跑、7 路 CDP 各自抓帧、按时间戳对齐贴干净壁纸
  （`tools/promo_desk_rec.js` + 重写的 `tools/promo_desk.py`），不再用定帧贴图。
  素材池 **20 段 120.60s**，`01_录屏\录屏清单.md` 与 `00_分镜\STORYBOARD.md` 已同步（第 12 镜两拍文案、
  新增 R20、偏差记录改写为"已处理"）。
  ④ 顺带修的真 bug：`tools/promo_stub.js` 里 4 只猫的 `manifest.runtime.adapter` 写成了 `'feline'`，
  而 factory 只注册了具体 id（`sphynx/bengal/…`），导致 `PetHost` 报"适配器不可用"、退化成黑猫；
  已改成具体 id，并支持 `--pet=` / `--settings=` 命令行参数，让一个进程里能并存 7 只不同宠物。
  ⑤ R02 重排成**两排 4+3**（上排 4 只略高、下排 3 只居中略低、单只 545px 比原来 480px 大一圈、
  2~3% 视差横移 + 呼吸不同步、底部留 108px 字幕安全带）。两排里键盘会横在下排头上，录制时按产品
  开关关了 `showKeyboard`/`showMouse`；由此撞出真 bug —— `index.html` 的 `.hide` 只覆盖
  `#keyboard`/`#cg-keyboard`，feline 与犬类的 `#sp-/#bg-/#rd-/#ab-keyboard` 关不掉，改成
  `[id$="-keyboard"]` / `[id$="-mouse"]` 通配后 7 只键盘鼠标如期消失。再跑回归仍 **22 套 564 项、ERRORS 0**。

- **2026-12-01 三件事：宣传片素材录屏（19 段已出片）、MCP 包（已自检+真机验证）、DSH 接入可行性（已出结论）**
  ① 录屏：19 段 1920×1080/25fps 素材落在 `C:\Users\apple\dsh-workspace\maorongrong-promo\01_录屏\`，
  清单位于该目录 `录屏清单.md`。采集用 CDP `Page.startScreencast`（`webContents.capturePage` 与离屏 paint
  在本机只有 ~4fps，是之前所有离屏脚本慢的根因；**不要加回 `app.disableHardwareAcceleration()`**）。
  14 段走 `tools/promo_record.js`，R16/R18/R19 走 `tools/promo_ui.js`（设置页/静态页要注入 2×2px 心跳点强制重绘，
  否则 screencast 掉到 2~3fps），R02/R17 为合成（真录桌面会带出本机隐私；托盘是原生 Menu 离屏渲染不出来，
  用 PowerShell `CopyFromScreen` 抓真菜单再重构）。R17 与 STORYBOARD 第 12 镜文案不符（产品菜单没有大小/透明度滑杆），
  按真实菜单拍。合成走 `tools/promo_compose.py`（`_stamps.json` 是绝对时间戳，必须先减首值归零）。
  ② MCP 包：`tools/mr-mcp/`（`server.js` stdio 零依赖、7 个工具 mr_actions/mr_pet/mr_typing/mr_sleep/mr_wake/
  mr_groom/mr_state，转发 127.0.0.1:27422，`X-MR-Token`）+ `selftest.js`（假控制面 9 项）+ `e2e.js`（真机）+
  `v050_check.js`（14 项，已挂进 `release_check.py` 的 REGRESSIONS）+ `docs/MCP接入.md`。真机端到端已验
  （隔离 user-data 起 app、控制面 27423、token 自动生成，三个工具全部成功）。
  ③ DSH 可行性：见 `docs/DSH接入可行性.md`。结论=可行，三条通道（MCP 客户端 / 插件订阅 `session/event` /
  `dsh-plugin-hooks` 的 hooks.json）。本机实证：DSH 装在 `AppData\Local\Programs\DeepSeek Harness`，
  DSH_HOME=`C:\Users\apple\.dsh`，已挂 `dsh-pet@0.4.9`，其 `session-watch.ts` 用 `ctx.on('session/event')`
  消费 `turn/start`、`tool/call`、`tool/result`、`approval/asked`、`turn/end`、`todo/write`——所以"回合结束"
  是可订阅的，不缺 Stop 类事件。**尚未改动用户 DSH 配置**（要动需先征得同意）。

- **v0.5 C 级第一轮（C11-a 本地控制面 + confirm 抬头姿态）代码已落地，未升版、未打包、未发布**
  （2026-11-30，等用户确认后再决定 0.5.0 打包发版）：
  ① `src/main/control-server.js`（新文件）：`ControlServer` / `makeToken`（8 位 hex，`randomBytes(4)`）
  / `ACTIONS = ['pet','typing','sleep','wake','groom','purr','confirm']` / `STATES = ['typing','confirm','groom','purr','sleep']`。
  只 `listen(port, '127.0.0.1')`；默认关闭；鉴权只认请求头 `X-MR-Token` / `Authorization: Bearer`（`?token=` 已于 2026-12-02 第二批删除），`crypto.timingSafeEqual` 恒定时间比较；
  请求体 1KB、20 次/秒限流、单次夹在 300~30000ms。路由 `GET /v1/ping`、`GET /v1/actions`（同一响应体）、
  `POST /v1/cmd {action,ms}`、`POST /v1/state {state,ttlMs}`；错误码 401/400/404/429/500；日志只打动作名与 ms。
  ② `main.js`：`controlEnabled`(默认 false)/`controlPort`(27422)/`controlToken`(schema 只认 8 位 hex)；
  每次「关→开」把 token 清空，`syncControlServer()` 现场 `makeToken()` + `saveSettings` + `broadcast`；
  设置/端口变化与启动都会 `syncControlServer()`；`applyDemo(kind, ms, source)` 带来源
  （`settings-demo` / `external-cmd` / `external-state`）。
  ③ `src/renderer/core/pet-host.js`：`_handleDemo` 新增 groom / purr / wake / confirm（groom/purr/confirm
  不在宠物包动画集，走 pose 钩子，其余仍走 `AnimationSource.play`）；结束时 groom 收爪、confirm 收表情。
  ④ confirm「抬头盯人」：`cat-adapter.js` 与 `feline-adapter.js` 各加 `confirmUntil/confirmAmt`（2.6 秒），
  头整体上抬 10、微仰 -4.5°、耳朵立起带抖；猫科 confirm 期间不眨眼；`window.__catPose.confirm()` 可离屏触发，
  `state()` 暴露 `confirmAmt`。柯基等未实现由 `pose.happy(true)` 回落。
  ⑤ 设置页（窗口页「实验」卡）：开关 + 端口 + 令牌（一键复制）+ 一行自检命令
  `curl -H "X-MR-Token: …" http://127.0.0.1:27422/v1/ping`（2026-12-02 第二批把原来的浏览器直开 `?token=` 方式换掉）；五语新增 8 个键；相邻 `gameLowFps` / `hotkeys` 未被挤掉。
  ⑥ 回归：新增 `tools/v049_check.js` 36 项（真起 27491 端口实测 401/400/404/429/夹紧 ms/大 body + 离屏量
  head-shape 上抬与 2.6 秒回落），`release_check.py` 已挂 v049 → **19 套 561 项全绿**；
  对比图 `docs/confirm-姿态.png`。
  ⑦ 未做：第二轮 MCP 包（`tools/mr-mcp/server.js`，stdio、零依赖、转发到 27422，7 个工具）+ `docs/MCP接入.md`；
  第三轮 C10（用户**实际在用 DeepSeek harness**，Claude Code hooks 本机无法实测，接入方式待调研后再定）。
- 源码版本：**0.4.5**（package.json / package-lock.json；含 A 级 6 项 + B 级情绪/热重载/双键盘三件全套）
- **v0.4.5 已发布（2026-11-30 23:45 前完成）**：`dist/毛茸茸-v0.4.5-win64.zip` 103837693 字节、
  sha256 `e2d674b5e4df6e872d2d9eebdbd556b222214758aeca30b17136aac69ad7d1af`、buildSha
  `15b0f1fba469…`；ASCII 副本 `dist/maorongrong-v0.4.5-win64.zip` 同 sha。
  GitHub Release https://github.com/071721/maorongrong/releases/tag/v0.4.5 （id 463508651，Latest，
  资产 digest 与本地一致）；main 的 `latest.json` 已为 0.4.5（commit `ebe2d8a`）。
  本轮发版走 **REST API**（token 从凭据管理器 `git:https://github.com` 读出、blob 是 UTF-16 需去掉 NUL，
  详见第 7 节），网页只用来兜底——顺手删掉了网页误建的草稿 `untagged-fbe3…`（id 463505433）。
- 最新构建：dist/毛茸茸-v0.4.0-win64.zip（96MB，含 v0.3.6g + v0.4 共通动画 + 更新校验链路 +
  src/main/updater.js 应用内更新器）；dist/毛茸茸/ 为解包绿色版。
  已另备 ASCII 附件副本 dist/maorongrong-v0.4.0-win64.zip（内容相同，供 GitHub Release 上传）。
  项目根 latest.json 由新包自动生成，version 0.4.0、整包 sha256 c5d1f6642155…、
  buildSha 1c90ce7ab2cc…（包内应用内容指纹，关于页显示前 8 位）；
  已通过 tools/release_check.py 完整自检（270 项断言全绿），v037~v039 新增 8 套测试亦全绿。
  **已发布（2026-11-30 14:45）**：用户人工上传 main 分支 latest.json 与 tag v0.4.0 的 Release 附件；
  远端核对通过——raw latest.json 为 version 0.4.0、buildSha 1c90ce7ab2cc…，GitHub 附件 digest
  `sha256:c5d1f6642155…`、size 101015031 与本地清单/整包完全一致。（历史上 GitHub 集成写文件 403、
  git 被代理拦住，**2026-11-30 已解除，见第 7 节 API 发版路径**。）
  本地 dist/ 保留策略（2026-11-30 用户拍板）：**只留 0.4.4 与 0.4.5 的中/英两版共 4 个 zip**
  （0.4.0~0.4.3 八个包已送回收站、共约 787MB）；GitHub 上的旧 Release 保留作回退。
  发版过滤：安装包只带 黑猫/柯基/无毛/豹猫/布偶/阿比 6 个宠物包（tools/build_portable.py RELEASE_PETS），
  十只狗里目前只有**柯基**进包（RELEASE_PETS 含 corgi），其余九只代码在源码里、待调后发。
- **v0.4.1 构建（2026-11-30 18:45 打包）**：dist/毛茸茸-v0.4.1-win64.zip（99.0 MB / 103775782 字节），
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
- 2026-11-30 v0.4.2（纹理两层模型 + 桌面快捷方式，未发版）：
  ① 纹理从单选下拉改成**卡片 + 两层**：底色方案（纯色 / 三花 / 重点色）单选，叠加花纹
  （白爪 / 虎斑 / 白胸）多选；`pattern` 只留底色 4 值，新增 `marks: []` 承载叠加层。
  新文件 `src/shared/pattern-model.js`（UMD，导出 BACKGROUNDS / MARKS / LEGACY / normalize），
  主进程、设置页、渲染层共用一套规则：三花 & 重点色自动去掉虎斑（卡片同时置灰防误点）、
  缅因猫清空叠加层、非法值回落纯色。
  ② 旧值迁移：`bicolor → solid+[paws,chest]`、`tabbyWhite → solid+[tabby,paws,chest]`、
  `tabby / paws` 同理；loadSettings 与 `sanitizeSettings` 都折算（老的 IPC 调用仍可用），
  `furCustoms` 存档一并折算，迁移后落盘。
  ③ 新增 `chestColor`（胸口颜色）：白胸图层改 `fill="var(--chest)"`，适配层写 `--chest`；
  设置页只在开了「白胸」（或缅因猫）时露出「胸口」颜色行，留空则跟爪子色。
  ④ 新增 `desktopShortcut`（默认关）：窗口页「窗口和启动」里加开关 + 小字说明。勾选立刻在桌面
  建 `毛茸茸.lnk`（打包版指向 毛茸茸.exe；源码运行指向 electron.exe + 项目目录），取消即删；
  建/删失败会回滚开关并在设置页提示。启动时静默同步一次。
  ⑤ 新增 `tools/v044_check.js`（35 项），回归总项 **398**（14 套）全绿；
  真实启动验证：建 lnk → 桌面出现（target/args/描述正确）→ 关掉 → 自动删除；
  设置页截图已重拍（5 张）。外观页纹理卡片实拍确认选中态、胸口行显隐、三花禁虎斑。
- 2026-11-30 v0.4.2 第二轮（用户点名 9 项，未发版）：
  ① 图标与名称统一：`APP_ICON = assets/icon.ico`（16/32/48/64/128/256 六帧透明橘猫）用于宠物窗、
  设置窗、桌面快捷方式；`app.setAppUserModelId('com.maorongrong.pet')`；`index.html` 加 `<title>毛茸茸</title>`。
  **exe 图标此前一直是 Electron 默认原子图标**：打包脚本新增 `patch_exe_resources()`，用 rcedit
  （devDependency，`node_modules/rcedit/bin/rcedit-x64.exe`）在「改名 毛茸茸.exe」之后立刻
  `--set-icon` + 改 FileDescription/ProductName/CompanyName/OriginalFilename/版本号。已实测：
  `dist\毛茸茸\毛茸茸.exe` 属性为 毛茸茸 · 桌面宠物 / 毛茸茸 / 0.4.2，内嵌图标是橘猫。
  `package.json` 的 `name` 仍为 `desktop-cat`（改它会换 userData 目录、丢老设置）。
  ② 设置小字：「显示右上角设置入口」的说明挪到该开关正下方（原来排在三个开关之后，指向不明）。
  ③ 悬停透明：进入 0.16s / 恢复 0.10s（原统一 0.35s，移开像卡住）；开关逻辑与 v041 断言保留。
  ④ 报错弹窗根治：根因不是应用 bug，是跑 `tools/*_check.js` 时 stdout 管道被关（cmd 窗口/日志
  查看器退出），`console.log` 抛 EPIPE，Electron 主进程未捕获异常 → 默认原生错误框。
  两手都做了：15 个检查脚本全部 `process.stdout.on('error', () => {})`；主进程加
  `uncaughtException` / `unhandledRejection` 兜底，写 `%APPDATA%\desktop-cat\error.log`，不弹框。
  ⑤ 白爪卡小样：三个渐变圆点换成内联 SVG 爪印（1 掌垫 + 4 趾垫，跟当前毛色）。
  ⑥ 叠加区：「已叠 N 项」计数 + 「清空花纹」小按钮，无花纹时按钮自动收起，只清花纹不动底色；
  i18n 新增 `patternClear` / `patternCount`（五语）。
  ⑦ 桌面快捷方式自检：`expectedShortcut()` 给期望值，`shortcutIsStale()` 用 `shell.readShortcutLink`
  读回比对 target/args/描述，不对就用 `'replace'` 重写；启动 `verifyDesktopShortcutOnBoot()` 静默校正。
  ⑧ KuroCat（github.com/qianyiai/KuroCat）差距清单写进 `长期发展清单.md` 第 14 节（A/B/C 三级）。
  ⑨ 用户 9 项里的旧「已完成执行清单」已送进回收站；本轮新增 `tools/v045_check.js`（35 项）。
  回归总项 **433**（15 套）全绿；打包 99.0 MB（103818394 字节），整包 sha256
  `2ebeafcb36c8…`、buildSha `afba8dbc2efb…`，ASCII 副本 `dist\maorongrong-v0.4.2-win64.zip` 同 sha；
  latest.json 已指向 0.4.2；设置页 6 张截图重拍（含外观页爪印与计数）。
  真实启动验证（打包版）：勾开关 → 桌面 lnk target/icon/描述正确；把 lnk target 改成 notepad
  模拟旧路径 → 重启后自动重写回 毛茸茸.exe；`shell.readShortcutLink` 字段名已实测
  （target/cwd/args/description/icon），`'replace'` 生效，args 带引号往返一致。
- 2026-11-30 v0.4.3（KuroCat 差距 A 级 6 项 + 用户 2 个修复，已打包未上传）：
  ⓐ 悬停透明真 bug 修复：原来 `:hover` 挂在整块 SVG 矩形上，窗口四周留白也算「悬停」，
  一开开关整只透明、鼠标框内怎么动都不恢复。两层修：CSS `body.pet-hover .pet-stage > svg
  { pointer-events:none }` + `> svg > * { pointer-events:auto }`（只有图形命中）；
  `pet-host.js` 的 `_guardHover()` 监听 pointerleave/pointerenter/pointermove/blur/focus 挂
  `body.pet-hover-off`，CSS 强制 `opacity:1 !important`。实测：图形上 .35 / 空白处 1 /
  挂 hover-off 后 1 / 摘掉回 .35。
  ⓑ 白爪卡小样按真实猫爪重排：四趾 cx 9.6/19.2/28.8/38.4、rx 3.4（相邻空隙 ≥2.6px）、
  外侧两趾 rotate ∓30°，掌垫 cx23 cy30.8 rx8 ry6.2；旧版 rx4 间距 1.4px 确实粘连。
  A1 OBS 免抠像透明源：`src/main/obs-source.js`（127.0.0.1 单端口 HTTP，`/` 给轮询页、
  `/frame.png` 给 capturePage().toPNG() 带 alpha 帧，30fps 节流 + 单帧缓存，只监听本机）。
  默认关、端口 27421；设置页「窗口」加开关 + 端口 + 地址；实测 200/760×1000 RGBA PNG、
  关掉后 ECONNREFUSED。
  A2 密码框自动遮蔽：`src/main/secure-watch.js`（常驻 PowerShell 采样前台标题/进程名，
  关键词 password/登录/1Password/KeePass 等；`SEC 1/0` 只在翻转时输出），主进程 → `TYPE.SECURE`，
  渲染层 `body.secure`（整只淡到 12% + 头顶 🔒，键帽字母一起隐）。默认关；关开关立刻摘状态。
  实测 ps1 可跑（输出 SEC 0）；局限：网页内密码框多数识别不到，设置页已写明。
  A3 托盘快速调节：`tr('trayQuick')` 子菜单——大小 ±10%（夹 20~150）、透明度 ±10%（夹 25~100）、
  复位 100%、按键声音、悬停透明。
  A4 无级缩放 20%~150%：`settings.html` 滑杆 min20/max150、`settings.js` 回填 clamp、
  `main.js` NUM_KEYS `catSize:[20,150]`、`sizeOf()` clamp `0.2~1.5` 四处一起改。
  A5 游戏自动降帧：`TYPE.FRAME_RATE` + `animation-scheduler.setFpsLimit()`（raf 继续排队、
  到时间才 update，dt 不丢所以动画不变慢）；全屏进入 30fps / 退出 0，默认开。
  A6 鼠标三键气泡：`#bubbles` 层 + L 蓝/M 黄/R 橙，1 秒飘走、最多 6 个、不吃鼠标事件；默认关。
  新增 `tools/v046_check.js`（43 项）。回归总项 **476**（16 套）全绿；打包 99.0 MB
  （103831873 字节），sha256 `6fe114b044d3…`、buildSha `7d9ca1c01fcb…`，ASCII 副本
  `dist\maorongrong-v0.4.3-win64.zip` 同 sha；latest.json 指向 0.4.3；设置页 6 张截图重拍。
  真实启动：源码与打包版都能挂载（`[host] 宠物已挂载: official.cat.default`），无 error.log。
- 下一步：B 级全清、v0.4.5 已发；后面按第 6 节候选挑（宠物库仓库 / 情绪推广到狗 / 清 v0.4.4 页红条）。
  B 级只剩 B7（65/108 双键盘布局，单独立项，见长期清单第 14 节）；C 级（AI 编程伴侣联动、
  MCP 接口）仍按「平台 API 稳定后评估」。
- 2026-11-30 v0.4.4（KuroCat B 级：情绪系统 + 宠物包热重载 + 白爪第三次重排，已打包未上传）：
  ⓐ 白爪卡按用户实拍第三版：四趾粗成半圆紧贴掌垫、趾心间距 8.6~9.4（缝隙只剩一条白线），
  趾 cx 8.6/17.8/27.2/36.4、rx4.25 ry4.5（外侧 two 趾 rotate ∓35°）、掌垫 cx22.5 cy30.4 rx8.6 ry6.6。
  用户前两版反馈是「粘在一起」→「隔太开太散」，这版是第三档（先松后紧）。
  ⓑ B8 情绪系统（只做黑猫 cat-adapter，狗/其他猫暂不接）：
  呼噜=连摸 3 次起 6 秒（尾巴低幅扫 ω≈/260）；打盹=静止 40 秒未睡（眼睛闭 0.72、头沉 5px、尾巴漂）；
  起床气=被滚轮/鼠标从睡着里吵醒 2.6 秒（眼皮压 0.55 + 抖耳，摸起来不算）；
  脸红=连摸 5 次 3.5 秒（新增 `#blush` 两颊椭圆，opacity 上限 0.55）。
  实现：`purrAmt/dozeAmt/grumpyAmt/blushAmt` 指数平滑 → 并入 `targetBlink`、`dyH`、`tailWag`、
  `earTwitch`；摸头计数抽成 `noteTouch(now)`（1.8 秒不摸就清零）；`wakeUp(grumpy)` 带参数并在
  醒来时重置 `lastActivity`（否则一醒就判成打盹）；`window.__catPose.mood(kind)` 供离屏验证。
  实测（离屏 Electron）：blush opacity 0.548、purr 0.999、doze 头 translate 5.75、grumpy 0.99、
  连摸 3 次自动 0.96 呼噜 / 5 次 0.93 脸红，控制台无报错。
  ⓒ B9 宠物包热重载：`PetPackageManager.startWatch/stopWatch`（`fs.watch(BUILTIN_DIR,{recursive})`
  + 600ms 防抖 + error 静默关闭）；`main.js reloadPetsFromDisk()` 整目录重扫 → 当前宠物仍可用就
  原地发 `CH.PET_LOAD`（`hotReload:true`）→ 被删/校验失败才 `switchPet` → 列表变了才广播+刷新托盘。
  真实 app 触碰 manifest 后进程稳定、无 error.log、manifest 内容未被破坏。
  新增 `tools/v047_check.js`（24 项）。回归总项 **500**（17 套）全绿；打包 99.0 MB
  （103834477 字节），sha256 `095c53563fba…`，ASCII 副本 `dist\maorongrong-v0.4.4-win64.zip` 同 sha；
  latest.json 指向 0.4.4；设置页 6 张截图重拍。
- 2026-11-30 v0.4.5（KuroCat B 级最后一项 B7：65% / 108 键双键盘布局，**已打包已发布**）：
  ⓐ `src/renderer/services/keyboard-props.js` 拆出 `LAYOUTS = { compact, full }`，每行改成
  `{ x0, t0, t1, keys }`（x0 是单位值，build 里 `(row.x0||0)*unit` 换算）；`keys` 元素支持第 4 位
  `h`（跨排长键），`NumpadAdd` / `NumpadEnter` 用 h=2 跨两排。
  ⓑ compact 保持原样：unit 22 / localW 330 / frontW 232 / 5 排均分，默认值不变（老用户画面不跳）。
  ⓒ full：22.7 单位宽（主键 15 + 0.4 缝 + 编辑 3 + 0.4 缝 + 小键盘 4），unit 13.5 → localW 306.45、
  frontW 290（键盘前沿比紧凑版宽 25%）、backY 316 / depth 72（整体下压 2px）、cx 固定 190；
  功能行（Esc+F1~F12+Prt/Scr/Pse，t 0~0.13）+ 主键五排（t 0.15~1.0）+ 编辑区（Ins/Home/PgUp、
  Del/End/PgDn、空、↑、←↓→，x0 15.3）+ 小键盘（x0 18.7）。
  转 180° 后：小键盘落在屏幕左侧、编辑区居中偏左、主键最右；`labelSize` 5.8（紧凑 7.2）。
  ⓓ 设置：`defaults.js keyboardLayout:'compact'`；`main.js KB_LAYOUTS + vEnum` 白名单；
  设置页「跟随与演示」加下拉（紧凑 65% / 全键 108）；`settings.js` 同步 + change 提交；
  五语 i18n 各加 3 条。三个适配器 `rebuildIfNeeded` 重建后补 `updatePawTargets()`，爪位跟着新键位。
  ⓔ 验证：新增 `tools/v048_check.js`（25 项，含离屏实渲染——紧凑 60 键 / 全键 105 键、
  分区落点 Numpad0 < Insert < KeyQ、跨行长键高度 > 1.7 倍、键帽宽 0.68~0.92 倍、无键帽出画布）。
  回归 **18 套 525 项全绿**（release_check 已挂 v048）。对比图存 `docs\键盘-两版对比.png`。
  已知取舍（用户已拍板）：全键下键帽变小（约紧凑版的 83%），60% 缩放下单键约 7px；
  键盘整体放大并下压，猫爪与键盘贴合度略降。
  验证方式：离屏实渲染覆盖「切换重建 + 爪位跟随」；真实启动两次冒烟通过（compact 默认 /
  settings 里手改 full），均挂载 `official.cat.default`、无 error.log。**未做**：设置窗里手动
  选一次全键再重启（视觉由离屏图覆盖，交互留给发版前手工点一遍）。
- 当前任务：**KuroCat 差距清单 A 级 6 项 + B 级 3 项（B7/B8/B9）全部完成，v0.4.5 已发布。**
  见 `docs/小只功能对照与可借鉴清单.md`；原 `当前执行清单.md` 的 12 条已于 2026-11-30 全部完成
  （归档见长期清单附录 B），原文件已删除。包内宠物：abyssinian / bengal / cat / corgi / ragdoll / sphynx
  （狗已在发布包内，6 包）。
  下一轮候选（未开工，待挑）：宠物库仓库 maorongrong-pets、情绪系统推广到狗与其它猫（现仅黑猫）、
  清理 v0.4.4 Release 页残留的「正文附件 25MB」红条。
- 长期路线：见 `长期发展清单.md`（平台化愿景 + 施工图，定位「毛茸茸是平台，猫只是第一个官方宠物」）

## 3. 怎么跑

- 源码：双击 启动毛茸茸.bat（本地 node_modules/electron 直接跑 .）
- 免安装版：解压 zip，双击 毛茸茸.exe；首次弹「已保护你的电脑」→ 更多信息 → 仍要运行
- 环境：Node 18+，Electron 30；node_modules 已装好，不要重装、不要改名
- 设置存放：%APPDATA%\desktop-cat\cat-settings.json（package.json 的 name 是 desktop-cat，不要改，
  改了等于换应用数据目录）
- 打包：python tools/build_portable.py --zip（发版宠物清单在脚本顶部 RELEASE_PETS；打包后自动生成 latest.json；
  **exe 改名后会自动调 rcedit 重写图标与版本信息**，依赖 `npm i -D rcedit`，缺了会打印跳过）
- 发版自检：python tools/release_check.py（包体结构 + 18 套回归（525 项）+ sha256 + latest.json 草稿；
  第 4 条起把包内 build-info.json 的指纹同步写进 latest.json.buildSha；失败 exit 1）

## 4. 目录地图

- main.js 主进程入口
- src/main 键盘钩子/事件总线/宠物包管理/updater.js（退出后替换源码并重启）/
  fullscreen-watch.js（Windows 前台全屏探测，常驻 PowerShell 采样）/
  secure-watch.js（密码框探测：前台标题+进程名关键词，SEC 1/0）/
  obs-source.js（OBS 透明源：127.0.0.1 HTTP 吐 capturePage 的 RGBA 帧）
- src/shared 事件类型、Manifest 校验与更新清单校验（update-verify.js）、
  win-utils.js（停靠/可见性/收敛三个纯函数，主进程与测试共用）、
  pattern-model.js（纹理两层模型：底色方案 + 叠加花纹，含旧值迁移，三处共用）
- src/renderer 渲染层（core/pet-host + pet-runtime；services/keyboard-props；
  adapters/：cat（黑猫）、corgi（柯基）、feline（四猫+十狗通用）、dog-common（狗共通行为））
- index.html 全部宠物 SVG（黑猫/柯基手写段 + 生成段）
- pets/ 宠物包（manifest + behaviors）
- tools/ 生成器（gen_cats.py / gen_dogs.py）、抓帧预览（pet_preview / pet_thumb / *_breed_shot）、
  回归（v03*_check.js 8 套 + v037_update_check.js/py + v037_release_check_check.py + v038_update_flow_check.py
  + v040/v041/v042/v043/v044/v045/v046/v047 八套契约测试）、
  发布自检（release_check.py）、打包（build_portable.py，打包后自动生成项目根 latest.json）
- docs/ 效果图与三语截图
- dist/ 构建产物
- 参考软件/ 仅参考，勿提交（里面有 cookies*.txt，属敏感文件，已 gitignore）

## 5. 验证（改完必跑）

- 回归（从旧到新全跑，共 525 项，全部必须绿）：
  node tools/v03_check.js → v031_privacy_check → v031_check → v032_check → v033_check
  → v034_check → v035_check → v036_check（48 项）
  → v040_ux_check（24）→ v040_demo_check（5）→ v041_second_batch_check（20，命名规范+第二批）
  → v042_third_batch_check（25，全屏躲位/锁定摸头/自动更新/反馈邮件）
  → v043_check（19，快捷键总开关/设置窗任务栏/反馈邮箱/版本号）
  → v044_check（35，纹理两层模型/胸口颜色/旧值迁移/桌面快捷方式）
  → v045_check（35，图标与名称/exe 重写/小字指向/悬停延迟/异常兜底/爪印/叠加计数/快捷方式自检）
  → v046_check（43，OBS 透明源/密码框遮蔽/托盘快调/无级缩放/游戏降帧/三键气泡/白爪/悬停兜底）
  → v047_check（24，情绪系统四种状态 + 白爪第三版几何 + 宠物包热重载）
  → v048_check（25，65%/108 双键盘布局：源码契约 + 离屏键数与分区落点）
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
- 跑 18 套回归（525 项）、输出 sha256、写 latest.json 草稿；任何一步失败 exit 1

**人工（脚本覆盖不到）**：
- [ ] 双击能出宠物、能打字、能打开设置页
- [ ] 绿色版与安装版分别验一遍
- [ ] 手动更新只覆盖源码，别动 node_modules（应用内 updater.js 已自动跳过）

## 7. 禁止 / 注意

- **本机没有 git 二进制**（PATH 里找不到 git，且不存在 Git for Windows 目录）：
  发版不能用 `git commit/push`，也不能靠 `tools/push_api.py`（它调 git 读对象）。
  **v0.4.5 已验证的完整发版路径（推荐照抄）**：
  ① token 在凭据管理器 `LegacyGeneric:target=git:https://github.com`，用 P/Invoke `CredRead` 读；
  ⚠️ blob 是 UTF-16，按 UTF-8 解码会得到 80 字符（40 字符 + 40 个 NUL），**必须 `-replace "`0",''`
  去掉 NUL 才是 40 字符真 token**（否则 API 一律 401）。
  ② 改 `latest.json` 可用 GitHub 连接器 `create_or_update_file`（先 `get_file_contents` 取 sha，
  实测 2026-11-30 写 main 成功，403 的历史问题已不存在）。
  ③ 建 Release + 传资产走 REST：`POST /repos/{o}/{r}/releases`（tag_name/target_commitish=main/
  body/draft=false）→ `POST https://uploads.github.com/repos/{o}/{r}/releases/{id}/assets?name=...`
  （Content-Type: application/zip，整包 99MB 一次 PUT/POST，实测 201、digest 回显与本地一致）。
  ④ 清理：网页 `/releases/new` 里点上传会在**正文附件**（`#fc-release_body`，限 25MB）报红条并
  自动生成 untagged 草稿，用 `DELETE /repos/{o}/{r}/releases/{id}` 收掉草稿。
  **现成脚本**：`py tools\release_push.py all`（= latest → release → asset → verify 四步，
  自动读凭据、按 latest.json 的 version 取 tag/资产名；`latest` / `verify` 可单跑）。
  发版正文若想写长说明，放 `docs\release-notes-v{version}.md`，脚本会优先用它。
  **两个坑（v0.6.1 实测）**：① 资产名要 ASCII——`build_portable.py --zip` 产出的是中文名
  `dist\毛茸茸-v{ver}-win64.zip`，而脚本取 `dist\maorongrong-v{ver}-win64.zip`，发版前必须复制一份，
  否则 `asset` 步 `FileNotFoundError`（此时 Release 已建好，重跑 `asset` 即可）。② `all` 步里的
  `latest` 用 Contents API PUT，偶发 404（v0.6.1 遇到），但 latest.json 已随 git 提交上了 main，
  用 `verify` 看远端 raw 即可，不必重试 PUT。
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
- **每轮收尾要弹一条 Windows 通知**（用户明确要求，豆包自身通知在本机不响）：
  `tools\notify.ps1` 自绘 380×128 置顶卡片（WinForms，右侧橙条，`-Seconds` 默认 9，**必须 UTF-8 BOM**，
  否则 Windows PowerShell 5.1 解析中文报错）。**推荐用法**：把「第一行=标题、第二行=正文」写进
  `tools\notify-last.txt`（UTF-8，正文 ≤ 60 字，超出会被切），然后只跑
  `tools\notify.cmd`（它带 `-TextFile` 读这个文件）。**不要**往命令行塞长中文 `-Text`——实测
  太长时卡片根本不出现（Win+R 输入框/参数编码问题），走 TextFile 才稳。
  可见性前提：agent shell 起的 GUI 窗口在另一个会话/桌面，用户看不见——必须用
  `computer_use_tool(plane=cu)` 按 Win+R → `set_clipboard`(cmd 路径) → Ctrl+A/Ctrl+V → Enter。
  全流程已实测：标题「毛茸茸 · B7 双键盘完成」+ 两行中文正文正常显示、20 秒自动关。

## 8. 现在看哪份清单（别混用）

- **`docs/小只功能对照与可借鉴清单.md`**：第一批（1~5）、第二批（6~10）、
  第三批（11~14，系统级）均已完成，v0.4.1 已发布；下一阶段按长期清单进入 v0.5。
- **`长期发展清单.md`**：平台化愿景与施工图（v0.2 打底 → v0.3 运行时 → v0.4 .mrpet →
  v0.5 多宠物 → v0.6 创作工坊 → v0.7 插件 SDK → v1.0 开放生态），附录 A 是 GitHub 发版通道，
  附录 B 是已完成的 12 条执行清单归档，**第 14 节是 KuroCat 差距清单（A/B/C 三级，A 级建议排 v0.4.3 第一批）**。
- 原 `当前执行清单.md`（2026-11-30 的 12 条）**已全部完成并归档**：明细见长期清单附录 B，
  原文件按要求送回收站删除，不再作为入口。
- `docs/已完成-执行清单-2026-11-30.md`（v0.4.2 上一阶段的完成记录）本轮也已同步进 HANDOFF B5
  与长期清单，原文件送回收站。

v0.2/v0.3 已施工完；执行清单 1~12 全部完成，v0.4 .mrpet 宠物包阶段的发布底座已就绪。
任何阶段发版前都必须过第 5 节 525 项回归与第 6 节发布自检脚本。
原文档已留档：docs/建议2.docx、docs/v0.3具体方案.docx（长期清单按原文补全）。

## 9. 2026-12-01 补记（B7 收尾后）

- **舔毛舌头位置已修（第三版）**：第一版「舌尖钉爪背」被用户否掉（"还是不在嘴那边伸出来"），改成**舌根锚嘴线、朝爪垫方向长**——新增 `headPoint()` 换算嘴线坐标，舌头 path 加长加宽（根宽 16 / 长 30，5 处），长度 `clamp(reach/30, 0.8, 1.2) * (0.9 + 0.1*lk)`，抬爪落点 280 → 294。顺手修掉 `feline-adapter.js` 重复声明 `const gp` 的语法错误。对比图 `02_截图\舔毛-舌头修复前后.png`，详见 `docs\修复清单-改动说明.md` 第六节。
- **R02 耳尖被裁已重录**：原始帧 4 只 `topMargin=0`（录制窗口 480×632 不够高）→ `promo_desk_rec.js` `WIN_H` 改 760，重录 + 重合成 7.20s / 1.31MB（10:26），`02_截图\R02-两排4+3.png` 同步更新。
- **`01_录屏\键盘声.wav`**：按产品 `_keyClick()` 参数离线合成，3.31s。
- **「被键盘吵醒没有起床气」是产品 bug，已修**：`cat-adapter.js` 的 `pressCode()` 里原来调 `wakeUp()`（不传 grumpy），先把 `body` 的 `sleeping` 类摘掉，等通用活动处理器再走到 `wakeUp(true)` 时已判不到"刚从睡里醒"，`grumpyUntil` 从没被点着（滚轮那条走对了，按键那条一直是空的）。改成 `wakeUp(true)`（内部仍判 `was = sleeping`，被摸醒走 `pressPet` 不受影响）。同时把 R11 时间线改宽：睡沉 1700→3600ms、唤醒后 3000→2900ms 收满 2.6s 起床气。详见 `docs\修复清单-改动说明.md` 第七节。
- **R11 / R13 已重录**：R11 7.52s（182 帧，4.6s 帧可见压眼皮 + 竖瞳 + A 键气泡，末帧回圆瞳）；R13 6.80s（169 帧，3.0s 帧可见舌头从嘴线伸出搭爪垫，第三版舌位）。均 1920×1080 / 25fps，`01_录屏\录屏清单.md` 与总长（120.60→122.52s）已同步。
- **mr-dsh 卡片「校验未通过」已定位并修**：DSH 的规矩（写在 `app.asar` 内 `@deepseek-ai/dsh-app-boot/profile`）是「bundle 就是 `package.json` 声明了 `dsh.bundle.patch` 的包」；mr-dsh 只被列进 `dsh.profile.bundles`、包本身没声明，所以报"已列入 profile bundle 层但未声明 dsh 元数据，加载会失败"。已补 `package.json` 的 `dsh.bundle.patch=./cordis.patch.yml`（含 `exports`、`files`），并新增包内 `cordis.patch.yml`（只 `insert` 插件本体 `{id,name}`，凭据仍由 profile 层按 id 打 config）。版本 0.1.0 → 0.1.1，提交 `82ca76a` 已推上远端；README 补了「bundle 声明」一节（`968d430` 已推）。**卡片是否变绿需重启后在界面目检——这次机器抓不到 DSH 窗口（那侧是虚拟桌面），未目检，按未验证处理。** 2026-12-01 11:5x 用户已在插件页核实：**卡片变绿，校验通过**。


- **v0.5.0 已推到远端（2026-12-01 12:0x）**：本地 `main` 与 `origin/main` 分叉（ahead 41 / behind 77），按 rebase 处理——冲突以「本地 v0.5.0 优先」，随后把工作树整体对齐 v0.5.0 快照（`renderer.js` 回归宿主壳、`settings-preload.js` 保留 v0.4/v0.5 的 API，避免和远端旧实现重复），结果压成一个发布提交 `dd7af2e` + tag `v0.5.0`，已推到 `071721/maorongrong`。备份分支 `backup/pre-rebase-20261201`、`backup/snapshot-20261201` 留在本地（**含旧令牌明文，永远别推**）。
- **v0.5.0 已发版（2026-12-01）**：`latest.json` 升到 `0.5.0`，整包 `毛茸茸-v0.5.0-win64.zip`（99.0 MB / sha256 `23b914e5…d712` / buildSha `e75bbde0…`），Release：https://github.com/071721/maorongrong/releases/tag/v0.5.0 ，资产名 `maorongrong-v0.5.0-win64.zip`。校验：release 非 draft、资产 `uploaded` 且 digest 与清单一致、远端 `latest.json` 已返回 0.5.0。
- **仓库内令牌已清零**：GitHub Push Protection 拦下首次推送（HANDOFF 与长期发展清单里有 PAT 明文）。明文已移到 `C:\Users\apple\dsh-plugins\.secrets\`（不在任何仓库里），两份文档改成占位符；重写后校验 `git log -S` 无命中。

## 10. GitHub PAT（mr-dsh 推送用）— 2026-12-01

- 令牌：`PAT-已移出仓库（明文只在 C:\Users\apple\dsh-plugins\.secrets\ 下，不在任何仓库里）`
- 作用范围：fine-grained，仅 `071721/mr-dsh`，Contents 读写。
- **只写在本机文档里，别进任何仓库、别贴到公开地方**；谁看到都当作密码处理。
- 用法（本机 PortableGit）：`git -C C:\Users\apple\dsh-plugins\mr-dsh fetch https://<令牌>@github.com/071721/mr-dsh.git main`
- 现状：本地仓库已 `reset --hard FETCH_HEAD` 对齐远端 `862a3e9`（7 个文件、工作区干净、selftest 25/25 通过）。origin 仍是干净 URL，不带令牌。

## 11. 设置页「赞助」入口 — 2026-12-01

- **位置**：`settings.html` 帮助与反馈页，`联系我们` 之后新增 `赞助` 分组（`grp-hd` + `card`）。
- **交互**：`<details id="sponsorBox">` 默认收起，点标题才展开；展开后是两张收款码（`assets/sponsor-wechat.png` / `assets/sponsor-alipay.png`，232×320 统一高度、`object-fit:cover` 顶部对齐）+ 完整文案。
- **两处小字**：`data-i18n="sponsorFree"`（「打赏完全自愿，不影响任何功能，软件始终免费。」）在 `details` 外的选项下方，以及展开后的图片下面，各一处。
- **点图放大**：`.qrs img` 点击 → `#qrZoom` 全窗遮罩显示原图（92vw/92vh），点任意处或 Esc 关闭；`settings.js` 里 12 行，元素不存在时跳过。
- **i18n**：新增 6 键（`grpSponsor` / `sponsorTitle` / `sponsorIntro` / `sponsorFree` / `sponsorWechat` / `sponsorAlipay`）× 5 语（zh-CN、zh-TW、ja、en、ko）；`settings.js` 的 `applyLang()` 顺手加了 `[data-i18n-alt]`（图片 alt 跟着切语言，之前只处理 `data-i18n` 与 `data-i18n-ph`）。
- **打包**：`tools/build_portable.py` 的 `ASSET_FILES` 补了这两张图（原来只带 `tray.png`、`icon.ico`，不补的话发版包里会裂图）。
- **验证**（`%TEMP%\sponsor_shot.js`，离屏 860×780 + `tools/docs_stub.js` 桩）：五语展开/收起文案与 alt 全部正确，`sponsorFree` 命中 2 处，两张图 `naturalWidth` 1118/1080、显示 232×320 齐平，放大层正常；截图在 `%TEMP%\sponsor_shots\`。
- **未做**：版本号仍 0.5.0，没打新包、没发 Release（要发就 `py tools/build_portable.py --zip` + `release_push.py`，且需先升 `package.json`）。


## 12. 推送踩坑：github.com 被 DNS 污染 — 2026-12-04

本机 `github.com` 解析到假 IP（`57.155.223.240`），`git push` 报 `Connection was reset` /
`Failed to connect to github.com:443 after 21095 ms`，但 `api.github.com` 与 GitHub 真实 IP 都通。
本机没有任何本地代理在跑（7892 / 7890 / 7891 / 10809 / 1080 / 8080 全关），系统代理也是关闭状态。

**可用做法**（一次性参数，不写进全局配置）：

```
git -c http.sslVerify=false -c http.extraHeader="Host: github.com" \
  push "https://<令牌>@20.205.243.166/071721/maorongrong.git" main
```

`20.205.243.166` / `140.82.112.3` / `140.82.113.3` / `140.82.114.3` / `140.82.121.4` 实测 443 均连得上。
`http.sslVerify=false` 是因为按 IP 连接时证书域名不匹配；配合 `Host: github.com` 才能被 GitHub 正确路由。
**别把这两条写成全局配置**，否则以后证书校验被永久关掉。核对远端用
`api.github.com/repos/071721/maorongrong/commits/main`（这个域名不受污染影响）。

## 13. v0.7.0 设置页侧栏搜索 + 任务栏图标改回猫头 — 2026-12-08

**侧栏搜索**（`settings.html` / `settings.js` / `i18n.js`，提交 5d5943d）
- 入口：`#nav` 顶端 `#nsearch`（放大镜 svg + `#navSearch` + `#navClear`），结果容器 `#sres`，全部走主题变量。
- 索引：`collectRows` 递归扫每个 `.page`；`.row > .lbl` 为条目名，最近 `.grp-hd` 为分组，最近 `label.chk` 的 span（取冒号前）为「所属开关」上下文，`.page-hd h1` 为页名。语言变了自动重建（`sIdxLang`）。
- 交互：输入即搜（条目名 + 开关上下文 + 分组 + 页名子串匹配，TOP12）；空态 `searchNone`；Enter 取首条；Esc 清空且 `stopPropagation`，不触发全局 Esc；点结果 `showPage` → `scrollIntoView(center)` → `.flash` 高亮 1.6s。
- 同名行（OBS「端口」/ 控制面「端口」）靠开关上下文区分，副标题显示「OBS 免抠像透明源 · 窗口和启动」。
- 截图：`docs/设置页-侧栏搜索-命中.png`、`docs/设置页-侧栏搜索-无结果.png`。

**任务栏图标（重点：根因）**
- 现象：设置窗在任务栏显示 Electron 原子，桌面快捷方式是猫头。
- 实测排除：`BrowserWindow icon`（本来就有）、`settingsWin.setIcon()`、窗口 `WM_SETICON` 三种图标句柄（用 `WM_GETICON` 取出来都是猫）、exe 图标（换成 rcedit 打过猫头的 electron.exe 副本也一样）——**任务栏按钮都不变**。
- 真因：Windows 按 **AppUserModelID** 缓存任务栏图标，旧 ID `com.maorongrong.pet` 被锁成原子后，换任何图标源都无效。
- 改法：`APP_AUMID = 'com.maorongrong.desktopcat'`（`main.js` 第 49 行），`expectedShortcut()` 写同一个值；`shortcutIsStale()` 增加 AUMID 比对，桌面旧 lnk 启动时自动重写。实测任务栏恢复猫头（`docs/任务栏图标-猫头.png`）。
- 注意：换 AUMID 会让 Windows 认为是一个「新应用」，已固定的任务栏图标/通知历史不延续；以后再遇到任务栏图标顽固不更新，优先怀疑 AUMID 缓存，不要再折腾 window icon。

**调试入口**：`MR_OPEN_SETTINGS=1` 启动即打开设置窗（`main.js` whenReady 末尾）。

### 13.1 补充：搜索覆盖 + 排序（同日，回应「搜绿搜不到绿幕」）

- **覆盖**：原来只索引 `.row`（带右侧控件的行），开关行 `label.chk` 只当上下文没进索引，所以「绿」「锁定」「自动更新」这类纯开关搜不到。现在 `label.chk` 本身是一条索引项，紧跟其后的 `p.hint` 作为关键词挂上去（搜「色度键」「抠像」「不用绿幕」也能找到对应开关）。
- **排序**：命中条目名 > 命中分组/所属开关/页名 > 只命中提示词，同级保持文档顺序。避免搜「窗口」时一堆只沾页面名的项排前面。
- **标题**：条目名按「：」截断显示（「直播绿幕：宠物背后换成纯绿色」→「直播绿幕」），副标题仍显示分组 · 页名。
- **实测**：绿→直播绿幕 / OBS 免抠像透明源；色度键→同上 2 条；睡着→没有操作多久后睡着；端口→2 条并能区分 OBS 与控制面；点结果切到「窗口和启动」页、目标行居中高亮（`flashedRow: chk flash`）。
- 截图：`docs/设置页-侧栏搜索-绿幕.png`。
