// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.5 小只清单第三批（11-14）静态契约测试。
   覆盖：Windows 全屏检测/挪位/看门狗、锁定时摸头、自动更新落地、反馈邮件。
   用法：electron tools/v042_third_batch_check.js  */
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
  const ch = read('src/main/channels.js');
  const pre = read('settings-preload.js');
  const fsw = read('src/main/fullscreen-watch.js');
  const i18n = read('i18n.js');
  const cat = read('src/renderer/adapters/cat/cat-adapter.js');
  const corgi = read('src/renderer/adapters/corgi/corgi-adapter.js');
  const fel = read('src/renderer/adapters/feline/feline-adapter.js');
  const I18N = require(path.join(ROOT, 'i18n.js'));
  const LANGS = Object.keys(I18N.dict);
  const WinUtils = require(path.join(ROOT, 'src/shared/win-utils.js'));

  // ---- 11：全屏检测 / 挪位 / 卡住恢复 ----
  check('C1 全屏躲位默认开、锁定摸头默认关、自动更新默认关',
    /fsDodge:\s*true/.test(defs) && /lockPet:\s*false/.test(defs) && /autoUpdate:\s*false/.test(defs), null);
  check('C2 三个新开关都进 IPC 白名单',
    /'lockPet'/.test(mj) && /'fsDodge'/.test(mj) && /'autoUpdate'/.test(mj), null);
  check('C3 主进程有全屏进入/退出/看门狗/开关联动四个函数',
    /function dockForFullscreen/.test(mj) && /function restoreFromFullscreen/.test(mj)
    && /function ensureOnScreen/.test(mj) && /function syncFullscreenWatch/.test(mj), null);
  check('C4 主进程用共享几何函数（停靠/可见性/收敛）',
    /WinUtils\.dockToCorner/.test(mj) && /WinUtils\.visibleIn/.test(mj) && /WinUtils\.clampRect/.test(mj), null);
  check('C5 检测器只在状态变化时输出 FS 行（不刷屏）',
    fsw.indexOf('$full -ne $last') >= 0 && /\/\^FS\\s\+\(\\d\)\//.test(fsw), null);
  check('C6 检测器只在 Windows 启动，PowerShell 挂了最多重试 3 次',
    /process\.platform !== 'win32'/.test(fsw) && /restarts >= 3/.test(fsw), null);
  check('C7 看门狗 30 秒一次，退出时清掉',
    /setInterval\(ensureOnScreen,\s*30000\)/.test(mj) && /clearInterval\(fsWatchdog\)/.test(mj), null);
  check('C8 退出全屏后重设置顶层级（修 Windows 掉层级）',
    /setAlwaysOnTop\(true, 'screen-saver'\)/.test(mj) && /win\.moveTop\(\)/.test(mj), null);

  // 纯函数行为
  const dock = WinUtils.dockToCorner({ x: 0, y: 0, width: 1920, height: 1040 }, 262, 306, 8);
  check('C9 右下角停靠：x=1650 y=726（1920x1040，262x306，边距 8）',
    dock.x === 1650 && dock.y === 726, dock);
  check('C10 可见性：完全出屏判 false，屏内判 true',
    WinUtils.visibleIn({ x: 2000, y: 20, width: 262, height: 306 }, [{ x: 0, y: 0, width: 1920, height: 1040 }]) === false
    && WinUtils.visibleIn({ x: 100, y: 100, width: 262, height: 306 }, [{ x: 0, y: 0, width: 1920, height: 1040 }]) === true, null);
  check('C11 卡住时收敛回工作区（不越界）',
    WinUtils.clampRect({ x: -900, y: 2000, width: 262, height: 306 }, { x: 0, y: 0, width: 1920, height: 1040 }).y === 734, null);

  // ---- 12：锁定时摸头 ----
  check('C12 三个适配器都实现 lockPet 分支',
    /settings\.lockPet/.test(cat) && /settings\.lockPet/.test(corgi) && /settings\.lockPet/.test(fel), null);
  const lockBranchClean = (src) => {
    const i = src.indexOf('if (settings.lock)');
    if (i < 0) return false;
    const lp = src.indexOf('settings.lockPet', i);
    const end = lp < 0 ? -1 : src.indexOf('return;', lp);
    if (end < 0) return false;
    return !/setInteractive/.test(src.slice(i, end));
  };
  check('C13 摸头分支不切换鼠标穿透（锁定仍点不到）',
    lockBranchClean(cat) && lockBranchClean(corgi) && lockBranchClean(fel), null);
  check('C14 设置页有锁定时摸头开关',
    /id="lockPet"/.test(html) && /'lockPet'/.test(sj), null);

  // ---- 13：自动更新 ----
  check('C15 启动 30 秒首发 + 每 6 小时循环',
    /setTimeout\(async \(\) => \{[\s\S]{0,400}?\}, 30000\)/.test(mj)
    && /6 \* 60 \* 60 \* 1000/.test(mj), null);
  check('C16 静默下载走 SHA-256 校验，不弹窗',
    /async function prepareUpdate/.test(mj) && /downloadUpdatePackage/.test(mj) &&
    /Verify\.verifyFileInfo/.test(mj) && /async function autoCheckUpdate/.test(mj), null);
  check('C17 准备好后写 pendingUpdate 并通知 + 托盘入口',
    /pendingUpdate = \{/.test(mj) && /new Notification/.test(mj) && /trayUpdateReady/.test(mj), null);
  const autoSec = (mj.split('async function autoCheckUpdate')[1] || '').split('function notifyUpdateReady')[0];
  check('C18 自动更新绝不自动重启（崩溃分级里的 relaunch 不算）',
    !/app\.relaunch/.test(autoSec) && !/autoRestart/.test(mj) && !/restartAndUpdate/.test(autoSec), null);
  check('C19 设置页有自动检查更新开关与说明',
    /id="autoUpdate"/.test(html) && /autoUpdateHint/.test(html) && /'autoUpdate'/.test(sj), null);
  check('C20 关掉自动更新会清掉定时器',
    /prev\.autoUpdate !== settings\.autoUpdate/.test(mj) && /scheduleAutoUpdate\(\)/.test(mj), null);

  // ---- 14：反馈邮件 ----
  check('C21 OPEN_MAIL 通道与设置页 preload 都接通',
    /OPEN_MAIL: 'open-mail'/.test(ch) && /openMail: \(\) => ipcRenderer\.send\('open-mail'\)/.test(pre), null);
  check('C22 邮件正文预填版本/指纹/系统，走 mailto（v0.4.1 起收件人已填正式邮箱）',
    /function openFeedbackMail/.test(mj) && /'mailto:' \+ FEEDBACK_EMAIL \+ '\?subject='/.test(mj)
    && /feedbackMailSubject/.test(mj) && /feedbackMailBody/.test(mj), null);
  check('C23 帮助页同时给 Issues 与邮件两个入口',
    /id="feedback"/.test(html) && /id="feedbackMail"/.test(html) && /feedbackMailHint/.test(html), null);

  // ---- 五语完整性 ----
  const keys = ['fsDodge', 'fsDodgeHint', 'lockPet', 'autoUpdateHint', 'trayUpdateReady',
    'updateReadyTitle', 'updateReadyNote', 'feedbackMail', 'feedbackMailHint',
    'feedbackMailSubject', 'feedbackMailBody'];
  const missing = [];
  LANGS.forEach((l) => {
    keys.forEach((k) => {
      const t = I18N.dict[l] && I18N.dict[l].t;
      if (!t || typeof t[k] !== 'string') missing.push(l + '.' + k);
    });
  });
  check('C24 五语都有第三批新增文案', missing.length === 0, missing.slice(0, 6));

  // ---- 文案迁移 ----
  check('C25 自动更新文案不再承诺「静默安装」',
    !/自动更新：有新版本时自动下载安装/.test(i18n), null);

  console.log('TOTAL ' + pass + ' PASS ' + fail + ' FAIL');
  app.exit(fail ? 1 : 0);
});
