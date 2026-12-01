// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.4.1 发版前静态契约测试。
   覆盖：桌面快捷键总开关、设置窗最小化进任务栏、反馈邮箱、版本号。
   用法：electron tools/v043_check.js  */
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
app.disableHardwareAcceleration();

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
function check(name, cond, got) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + ' — ' + JSON.stringify(got)); }
}

app.whenReady().then(() => {
  const defs = read('src/shared/defaults.js');
  const mj = read('main.js');
  const html = read('settings.html');
  const sj = read('settings.js');
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const i18n = read('i18n.js');
  const I18N = require(path.join(ROOT, 'i18n.js'));
  const LANGS = Object.keys(I18N.dict);
  const rc = read('tools/release_check.py');

  // ---- 1：桌面快捷键总开关 ----
  check('D1 hotkeys 默认开（在 defaults 里）', /hotkeys:\s*true/.test(defs), null);
  check('D2 hotkeys 进 IPC 白名单', /'hotkeys'/.test(mj), null);
  check('D3 主进程有总开关函数，关闭时 unregisterAll',
    /function syncGlobalShortcuts/.test(mj) && /globalShortcut\.unregisterAll\(\)/.test(mj)
    && /if \(!settings\.hotkeys\)/.test(mj), null);
  check('D4 总开关开着时才注册三个快捷键',
    /settings\.hotkeys\) \{\r?\n\s+ok = globalShortcut\.register/.test(mj)
    && /globalShortcut\.register\('Control\+Shift\+Q'/.test(mj)
    && /globalShortcut\.register\('Control\+Alt\+L'/.test(mj), null);
  check('D5 applySettings 里 hotkeys 变化会重排快捷键',
    /prev\.hotkeys !== settings\.hotkeys/.test(mj) && /syncGlobalShortcuts\(\)/.test(mj), null);
  check('D6 启动时走统一注册（不再散着注册）',
    /  syncGlobalShortcuts\(\);\r?\n  applyAutoLaunch\(\);/.test(mj), null);
  check('D7 设置页窗口组有 hotkeys 复选框与说明',
    /id="hotkeys"/.test(html) && /data-i18n="hotkeysHint"/.test(html), null);
  check('D8 设置页同步与绑定列表都含 hotkeys',
    (sj.match(/'hotkeys'/g) || []).length >= 2, (sj.match(/'hotkeys'/g) || []).length);
  const hasAll = (key) => LANGS.every((l) => {
    const d = I18N.dict[l];
    return d && d.t && typeof d.t[key] === 'string' && d.t[key].length > 0;
  });
  check('D9 五语 hotkeys/hotkeysHint/toastShortcutsOff 齐全',
    hasAll('hotkeys') && hasAll('hotkeysHint') && hasAll('toastShortcutsOff'), null);

  // ---- 2：设置窗最小化留在任务栏 ----
  const mainWinBlock = mj.slice(0, mj.indexOf('function createSettingsWindow'));
  const setWinBlock = mj.slice(mj.indexOf('function createSettingsWindow'), mj.indexOf('function openSettingsFromTray') > 0 ? mj.indexOf('function openSettingsFromTray') : mj.indexOf('function openSettings'));
  check('D10 宠物主窗口仍不占任务栏', /skipTaskbar:\s*true/.test(mainWinBlock), null);
  check('D11 设置窗 skipTaskbar 为 false（最小化后能从任务栏点回来）',
    /skipTaskbar:\s*false/.test(setWinBlock), null);
  check('D12 最小化前摘置顶、restore 时挂回',
    /settingsWin\.setAlwaysOnTop\(false\);/.test(mj) && /settingsWin\.setAlwaysOnTop\(true\);/.test(mj)
    && /settingsWin\.on\('restore'/.test(mj), null);

  // ---- 3：反馈邮箱 ----
  check('D13 mailto 收件人填正式反馈邮箱',
    /mailto:' \+ FEEDBACK_EMAIL/.test(mj) && /baimob349@gmail\.com/.test(mj), null);
  check('D14 五语文案都写明收件地址已填好',
    LANGS.every((l) => /baimob349@gmail\.com/.test(I18N.dict[l].t.feedbackMailHint || '')), null);
  check('D15 五语反馈正文不再要求自己填收件人',
    LANGS.every((l) => {
      const s = I18N.dict[l].t.feedbackMailBody || '';
      return s.length > 0 && !/请填|請填|記入|적어|recipient$/i.test(s.replace(/\(The recipient is pre-filled[^)]*\)/, ''));
    }), null);

  // ---- 4：版本号与回归入口 ----
  check('D16 package.json 版本为 0.4.x', /^0\.[4-9]\.\d+$/.test(pkg.version), pkg.version);
  check('D17 package-lock 两处版本一致', lock.version === pkg.version && lock.packages[''].version === pkg.version, null);
  check('D18 release_check 已加入 v043', /v043_check/.test(rc), null);
  check('D19 全屏躲位默认开、自动更新默认关仍保持',
    /fsDodge:\s*true/.test(defs) && /autoUpdate:\s*false/.test(defs), null);

  console.log('---- v043: ' + pass + ' pass, ' + fail + ' fail ----');
  app.exit(fail ? 1 : 0);
});
