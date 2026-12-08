// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.4.2 第二轮静态契约测试（用户 9 项需求）。
   覆盖：图标与名称统一、设置小字指向、悬停延迟、报错兜底、白爪小样、
        叠加计数与清空、桌面快捷方式自检重写。
   用法：electron tools/v045_check.js  */
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
app.disableHardwareAcceleration();

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
let pass = 0, fail = 0;
function check(name, cond, got) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + ' — ' + JSON.stringify(got)); }
}

app.whenReady().then(() => {
  const mj = read('main.js');
  const html = read('settings.html');
  const sj = read('settings.js');
  const idx = read('index.html');
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const bp = read('tools/build_portable.py');
  const rc = read('tools/release_check.py');
  const I18N = require(path.join(ROOT, 'i18n.js'));
  const LANGS = Object.keys(I18N.dict);
  const hasAll = (key) => LANGS.every((l) => {
    const d = I18N.dict[l];
    return d && d.t && typeof d.t[key] === 'string' && d.t[key].length > 0;
  });

  // ---- 1：图标与名称统一（猫头像 / 毛茸茸）----
  check('A1 主进程定义 APP_ICON 指向 assets/icon.ico',
    /APP_ICON = path\.join\(__dirname, 'assets', 'icon\.ico'\)/.test(mj) && exists('assets/icon.ico'), null);
  // v0.7.0：任务栏图标改由 APP_AUMID 决定，断言改成「常量定义 + ready 前调用」，
  // 不再写死旧 ID（旧 ID 被 Windows 缓存成 Electron 原子，换图标源无效）。
  check('A2 ready 前设置 AppUserModelId',
    /const APP_AUMID = 'com\.maorongrong\.[a-z0-9.]+';/.test(mj)
    && /app\.setAppUserModelId\(APP_AUMID\)/.test(mj), null);
  check('A3 宠物窗与设置窗都带 icon: APP_ICON',
    (mj.match(/icon: APP_ICON/g) || []).length >= 2, (mj.match(/icon: APP_ICON/g) || []).length);
  check('A4 快捷方式图标用 APP_ICON 而非 exe',
    /icon: APP_ICON/.test(mj) && !/icon: process\.execPath/.test(mj), null);
  check('A5 宠物窗口标题为「毛茸茸」',
    /<title>毛茸茸<\/title>/.test(idx), null);
  check('A6 设置窗标题仍是毛茸茸设置',
    /<title>毛茸茸设置<\/title>/.test(html), null);
  check('A7 快捷方式名与描述固定毛茸茸',
    /DESKTOP_LNK = '毛茸茸\.lnk'/.test(mj) && /SHORTCUT_DESC = '毛茸茸 · 桌面宠物'/.test(mj), null);

  // ---- 2：exe 图标/版本信息重写（打包步骤）----
  check('B1 打包脚本重写 exe 图标与版本信息',
    /def patch_exe_resources/.test(bp) && /--set-icon/.test(bp) && /rcedit-x64\.exe/.test(bp), null);
  check('B2 exe 名称与属性改成毛茸茸',
    /("ProductName", "毛茸茸")/.test(bp) || /\(\s*"ProductName", "毛茸茸"\)/.test(bp), null);
  check('B3 改名后立刻打补丁（不依赖 --zip）',
    /patch_exe_resources\(new_exe, ver0\)/.test(bp), null);
  check('B4 rcedit 作为开发依赖已安装',
    exists('node_modules/rcedit/bin/rcedit-x64.exe'), null);

  // ---- 3：设置小字贴着开关 ----
  const iSwitch = html.indexOf('id="showSettingsHandle"');
  const iHint = html.indexOf('showSettingsHandleHint');
  const iHover = html.indexOf('id="hoverFade"');
  check('C1 设置入口说明紧跟开关、且在悬停开关之前',
    iSwitch >= 0 && iHint > iSwitch && iHover > iHint, { iSwitch, iHint, iHover });

  // ---- 4：悬停变透明恢复更快 ----
  check('D1 离开恢复过渡 ≤0.12s',
    /body\.pet-hover \.pet-stage > svg \{ transition: opacity \.1[0-2]s/.test(idx), null);
  check('D2 进入过渡仍保留且更柔',
    /svg:hover \{ opacity: \.35; transition-duration: \.1[4-8]s/.test(idx), null);
  check('D3 不再用 0.35s 统一过渡',
    !/transition: opacity \.35s/.test(idx), null);
  check('D4 pet-hover 开关逻辑未变',
    /classList\.toggle\('pet-hover'/.test(read('src/renderer/core/pet-host.js')), null);

  // ---- 5：报错窗口根治 ----
  check('E1 主进程兜住 uncaughtException / unhandledRejection',
    /process\.on\('uncaughtException'/.test(mj) && /process\.on\('unhandledRejection'/.test(mj), null);
  check('E2 异常写 error.log 到 userData',
    /path\.join\(app\.getPath\('userData'\), 'error\.log'\)/.test(mj), null);
  check('E3 主进程 stdout/stderr 吞 EPIPE',
    /process\.stdout\.on\('error'/.test(mj) && /process\.stderr\.on\('error'/.test(mj), null);
  const checks = fs.readdirSync(path.join(ROOT, 'tools')).filter((f) => /check.*\.js$/.test(f));
  const guarded = checks.filter((f) => /process\.stdout\.on\('error'/.test(read('tools/' + f)));
  check('E4 全部检查脚本都装 EPIPE 防护',
    checks.length > 0 && guarded.length === checks.length, { total: checks.length, guarded: guarded.length });

  // ---- 6：白爪卡片小样是爪印 ----
  check('F1 白爪小样换成爪印 SVG（1 掌垫 + 4 趾）',
    /p-paws-svg/.test(html) && (html.match(/<ellipse/g) || []).length >= 5, null);
  check('F2 不再用三个圆点占位',
    !/class="pthumb p-paws"/.test(html) && !/\.p-paws \{/.test(html), null);

  // ---- 7：叠加区计数与清空 ----
  check('G1 叠加区有已叠计数与清空按钮',
    /id="markCount"/.test(html) && /id="markClear"/.test(html), null);
  check('G2 计数文案按语言替换 {n}',
    /T\('patternCount'\)\.replace\('\{n\}'/.test(sj), null);
  check('G3 清空按钮只清花纹不动底色',
    /markClear[\s\S]{0,240}push\(\{ marks: \[\], furName: T\('custom'\) \}\)/.test(sj), null);
  check('G4 无花纹时不显示清空按钮',
    /clr\.style\.display = marks\.length/.test(sj), null);
  check('G5 五语 patternClear / patternCount 齐全',
    hasAll('patternClear') && hasAll('patternCount'), null);

  // ---- 8：桌面快捷方式自检并重写 target ----
  check('H1 读回 lnk 比对 target / args',
    /shell\.readShortcutLink\(lnk\)/.test(mj) && /function shortcutIsStale/.test(mj), null);
  check('H2 指向不对就用 replace 重写',
    /stale \? 'replace' : 'update'/.test(mj), null);
  check('H3 启动时静默校正',
    /function verifyDesktopShortcutOnBoot/.test(mj) && /verifyDesktopShortcutOnBoot\(\);/.test(mj), null);
  check('H4 结果回传是否重写过',
    /rewritten: !!rewritten/.test(mj) && /onDesktopShortcutResult/.test(read('settings-preload.js')), null);

  // ---- 9：版本与收尾 ----
  check('I1 package.json 已升到 0.4.x 且 lock 同步',
    /^0\.[4-9]\.\d+$/.test(pkg.version) && lock.version === pkg.version && lock.packages[''].version === pkg.version, pkg.version);
  check('I2 release_check 已挂 v045', /v045_check/.test(rc), null);
  check('I3 已完成旧清单已清走（进回收站）',
    !exists('docs/已完成-执行清单-2026-11-30.md'), null);
  check('I4 长期发展清单已记 KuroCat 差距',
    /KuroCat/.test(read('长期发展清单.md')), null);

  console.log('---- v045: ' + pass + ' pass, ' + fail + ' fail ----');
  app.exit(fail ? 1 : 0);
});
