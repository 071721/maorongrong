const { app, BrowserWindow, ipcMain, screen, Menu, Tray, globalShortcut, dialog, shell, nativeImage, clipboard, Notification } = require('electron');
const https = require('https');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn } = require('child_process');
const I18N = require('./i18n.js');
const CH = require('./src/main/channels');
const { MainEventBus } = require('./src/main/event-bus');
const { InputManager } = require('./src/main/input-manager');
const { PetPackageManager } = require('./src/main/pet-package-manager');
const { TYPE } = require('./src/shared/event-types');
const Verify = require('./src/shared/update-verify');
const BuildInfo = require('./src/shared/build-info');
const MRRDefaults = require('./src/shared/defaults');
const WinUtils = require('./src/shared/win-utils');
const { FullscreenWatcher } = require('./src/main/fullscreen-watch');

// v0.3 平台服务：输入统一由 InputManager 转成标准事件，宠物由 PetPackageManager 管理
const eventBus = new MainEventBus();
let input = null;
let petManager = null;

let win = null;
let tray = null;
let settingsWin = null;
let settingsDrag = null;     // 设置窗口拖动状态

const SETTINGS_FILE = path.join(app.getPath('userData'), 'cat-settings.json');
const TYPECOUNT_FILE = path.join(app.getPath('userData'), 'type-count.json');
let typeCount = 0;
let typeCountTimer = null;

// 项目主页（关于对话框里「打开 GitHub 仓库」指向这里）
const REPO_URL = 'https://github.com/071721/maorongrong';

// 大小档位（逻辑像素）
const SIZES = {
  tiny:   { w: 220, h: 290,  label: '很小' },
  small:  { w: 285, h: 375,  label: '较小' },
  normal: { w: 380, h: 500,  label: '标准' },
  large:  { w: 475, h: 625,  label: '较大' }
};

const DEFAULT_SETTINGS = MRRDefaults.clone();
let settings = { ...DEFAULT_SETTINGS };

// 当前界面语言：system 时跟随系统
function currentLang() {
  let tag = '';
  try { tag = app.getLocale() || app.getSystemLocale() || ''; } catch (_) { /* ignore */ }
  return I18N.resolveLang(settings.lang, tag);
}
function tr(key) {
  const d = I18N.dict[currentLang()] || I18N.dict['zh-CN'];
  return (d.t && d.t[key] != null) ? d.t[key] : (I18N.dict['zh-CN'].t[key] || key);
}
// manifest 的多语言名称按当前界面语言取
function petName(manifest) {
  if (!manifest || !manifest.name) return '?';
  return manifest.name[currentLang()] || manifest.name['zh-CN']
    || manifest.name[Object.keys(manifest.name)[0]] || '?';
}
// 卡片只按物种分（猫咪 / 狗狗），物种下面是宠物卡。托盘显示成
// 「狗狗 · 柯基」；猫咪显示「猫咪」。缅因猫是独立宠物项，直接显示「缅因猫」。
function petSpecies(manifest) {
  return manifest && manifest.species === 'dog' ? 'dog' : 'cat';
}
function petLabel(manifest) {
  const sp = petSpecies(manifest);
  if (sp === 'cat' && manifest && manifest.id === 'official.cat.default'
      && settings.pattern === 'mainecoon') {
    return tr('breedMaine');
  }
  const breed = petName(manifest);
  const base = sp === 'dog' ? tr('speciesDog') : breed;
  const extra = sp === 'dog' ? breed : null;
  return extra ? base + ' · ' + extra : base;
}
// 主题色淡化（设置窗背景用）
function tintHex(hex, t) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return '#f4fbf8';
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    .map((v) => Math.round(v + (255 - v) * t).toString(16).padStart(2, '0'));
  return '#' + ch.join('');
}

function loadSettings() {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const data = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
      settings = { ...DEFAULT_SETTINGS, ...data };
    }
  } catch (_) { /* ignore */ }
  // 老版本只有 mini 布尔：折算成大小档位
  if (typeof settings.mini === 'boolean' && !settings.scale) {
    settings.scale = settings.mini ? 'small' : 'normal';
  }
  delete settings.mini;
  try { fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2)); } catch (_) { /* ignore */ }
}
// 执行清单第 5 条：设置撤销栈（限深 10）。写盘前压当前快照，只在成功后提交。
const UNDO_DEPTH = 10;
const undoStack = [];
function pushUndo() {
  undoStack.push(JSON.stringify(settings));
  if (undoStack.length > UNDO_DEPTH) undoStack.shift();
}
function saveSettings(data) {
  pushUndo();
  settings = { ...settings, ...data };
  try { fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2)); }
  catch (_) { undoStack.pop(); /* 写盘失败不留下幽灵快照 */ }
}
// 撤销一步：恢复上一个快照、落盘、同步 UI 与运行态。
function undoSettings() {
  if (!undoStack.length) return { ok: false, reason: 'empty' };
  settings = JSON.parse(undoStack.pop());
  try { fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2)); }
  catch (_) { return { ok: false, reason: 'disk' }; }
  broadcast(settings);
  refreshTrayMenu();
  return { ok: true, count: undoStack.length };
}
// 第 6 条：恢复单项/全部默认值（唯一来源 src/shared/defaults.js）。
function resetSettings(keys) {
  const patch = {};
  if (Array.isArray(keys) && keys.length) {
    for (const k of keys) {
      const p = MRRDefaults.patchFor(String(k));
      if (p) Object.assign(patch, p);
    }
  } else {
    Object.assign(patch, MRRDefaults.clone());
  }
  if (!Object.keys(patch).length) return { ok: false, reason: 'unknown' };
  saveSettings(patch);
  broadcast(settings);
  refreshTrayMenu();
  return { ok: true, keys: Object.keys(patch) };
}
function loadTypeCount() {
  try {
    if (fs.existsSync(TYPECOUNT_FILE)) {
      const data = JSON.parse(fs.readFileSync(TYPECOUNT_FILE, 'utf8'));
      typeCount = Number(data.count) > 0 ? Math.floor(Number(data.count)) : 0;
    }
  } catch (_) { /* ignore */ }
}
function saveTypeCount() {
  if (typeCountTimer) clearTimeout(typeCountTimer);
  typeCountTimer = null;
  try { fs.writeFileSync(TYPECOUNT_FILE, JSON.stringify({ count: typeCount })); } catch (_) { /* ignore */ }
}
function bumpTypeCount() {
  typeCount += 1;
  if (!typeCountTimer) typeCountTimer = setTimeout(saveTypeCount, 2000);
}
// 有些品种比别人高（缅因猫耳朵长），窗口上方要多留一块透明空间放耳朵。
// 数值按 380 宽的标准档位算，其它档位等比放大。
const HEADROOM = { mainecoon: 46 };
// v0.3.6：向上拉长的宠物需要额外顶部空间放耳朵/头，否则会被 500px 画布裁掉。
// v0.3.6b：拉长比例加大（狗/无毛猫 1.22）且头组放大 1.28，按宠物给余量
//（svg overflow visible，内容超出 viewBox 也能画，但窗口得够高）。
// v0.3.6f：立耳降 1/3（EAR_HK 1.33）后耳尖到 viewBox 上方约 25，狗统一 70（留 ~45 余量）
const PET_HEADROOM = {
  sphynx: 86,                                   // 1.22 拉长 + 头组 1.28（大耳尖超出最多）
  bengal: 46, abyssinian: 46,                   // 1.10 拉长
  shiba: 70, husky: 70, golden: 70, samoyed: 70, bordercollie: 70,
  australian: 70, germanshepherd: 70, rural: 70, poodle: 70, bichon: 70,
};
let petHeadroom = 0;
function headroomOf() {
  if (!petManager || !petManager.activeId) return 0;
  const id = String(petManager.activeId);
  const hit = Object.keys(PET_HEADROOM).find((s) => id.indexOf('.' + s + '.') >= 0);
  return hit ? PET_HEADROOM[hit] : 0;
}
function sizeOf() {
  // 自定义大小倍率：以标准档 380×500 为基准等比缩放；老档位值作为兼容兜底
  const z = Math.max(0.6, Math.min(1.6, Number(settings.catSize || 100) / 100));
  const legacy = SIZES[settings.scale] || SIZES.normal;
  const baseW = settings.catSize == null ? legacy.w : 380;
  const baseH = settings.catSize == null ? legacy.h : 500;
  const w = Math.round(baseW * z);
  const extra = HEADROOM[settings.pattern] || petHeadroom || 0;
  const h = Math.round(baseH * z) + (extra ? Math.round(extra * w / 380) : 0);
  return { w, h, label: Math.round(z * 100) + '%' };
}

// ================= IPC 入口白名单 =================
// 渲染层传来的设置先在这里过一遍：未知字段直接丢弃，类型/范围不符回退，
// 避免 IPC 入口被塞进任意键值写入设置文件或触发未预期的主进程行为。
const PATTERNS = ['solid', 'paws', 'bicolor', 'tabby', 'tabbyWhite', 'calico', 'point', 'mainecoon'];
const LANGS = ['system', 'zh-CN', 'zh-TW', 'ja', 'en', 'ko'];
const COLOR_KEYS = ['fur', 'fur2', 'fur3', 'earColor', 'earInner', 'tailColor', 'pawColor',
  'iris', 'irisR', 'pupilColor', 'pupilColorR', 'armEdgeColor',
  'kbColor', 'kbHiColor', 'mouseColor', 'mouseHiColor', 'uiAccent'];
const BOOL_KEYS = ['oddEyes', 'showMuzzle', 'glintShow', 'whiteEdge', 'showSettingsHandle', 'showKeyboard', 'showMouse',
  'mouseLeft', 'highlight', 'holdKey', 'eyeFollow', 'gameFollow', 'showLetters', 'keySound', 'hoverFade',
  'lock', 'lockPet', 'alwaysOnTop', 'fsDodge', 'hotkeys', 'green', 'autoLaunch', 'autoUpdate', 'privacy', 'showTypedLetter',
  'privacyBadge', 'typingStats', 'lightweight', 'activeKeysOnly'];
const NUM_KEYS = { catSize: [60, 160], opacity: [25, 100], glintX: [-100, 100],
  glintY: [-100, 100], glintSize: [30, 200], armEdge: [0, 2],
  followRange: [0, 200], keyVolume: [0, 100] };

const vColor = (v) => (v === '' || (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v))) ? v : undefined;
const vBool = (v) => (typeof v === 'boolean' ? v : undefined);
const vNum = (lo, hi) => (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(Math.max(lo, Math.min(hi, n))) : undefined;
};
const vEnum = (vals) => (v) => (vals.includes(v) ? v : undefined);

const SETTING_SCHEMA = {
  lang: vEnum(LANGS),
  pattern: vEnum(PATTERNS),
  earFold: vEnum(['off', 'left', 'right', 'both']),
  scale: vEnum(['tiny', 'small', 'normal', 'large']),
  sleepMin: vEnum([0, 1, 5, 10, 30]),
  furName: (v) => (typeof v === 'string' ? v.slice(0, 40) : undefined),
  privacyShortcut: (v) => (typeof v === 'string' && v.length <= 48 ? v : undefined),
  // 关于页已读版本（版本号最多几十字符）
  lastSeenVersion: (v) => (typeof v === 'string' && v.length <= 32 ? v : undefined),
  // 生效按键列表：最多 16 个短键名（'a' / 'space' / 'arrowup'…）
  activeKeys: (v) => {
    if (!Array.isArray(v)) return undefined;
    return v.filter((x) => typeof x === 'string' && x.length >= 1 && x.length <= 24)
      .slice(0, 16);
  },
  // 窗口位置：只接受有限范围内的整数坐标
  winPos: (v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
    const x = Number(v.x), y = Number(v.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
    if (Math.abs(x) > 100000 || Math.abs(y) > 100000) return undefined;
    return { x: Math.round(x), y: Math.round(y) };
  },
  // 自定义毛色存档：只留名字和颜色/花纹字段，最多 50 套
  furCustoms: (v) => {
    if (!Array.isArray(v)) return undefined;
    return v.slice(0, 50).map((c) => {
      if (!c || typeof c !== 'object' || Array.isArray(c)) return null;
      const out = { name: String(c.name == null ? '' : c.name).slice(0, 40) };
      COLOR_KEYS.forEach((k) => { const cv = vColor(c[k]); if (cv != null) out[k] = cv; });
      if (PATTERNS.includes(c.pattern)) out.pattern = c.pattern;
      const ae = vNum(0, 2)(c.armEdge);
      if (ae != null) out.armEdge = ae;
      return out;
    }).filter(Boolean);
  },
};
BOOL_KEYS.forEach((k) => { SETTING_SCHEMA[k] = vBool; });
COLOR_KEYS.forEach((k) => { SETTING_SCHEMA[k] = vColor; });
Object.entries(NUM_KEYS).forEach(([k, [lo, hi]]) => { SETTING_SCHEMA[k] = vNum(lo, hi); });

function sanitizeSettings(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  const out = {};
  for (const [k, check] of Object.entries(SETTING_SCHEMA)) {
    if (k in data) {
      const v = check(data[k]);
      if (v !== undefined) out[k] = v;
    }
  }
  return out;
}

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const { w, h } = sizeOf();
  // 位置记忆：上次在哪台显示器上，这次还在那里；显示器不在了（拔掉/换主屏）
  // 就迁移到最近的一块屏并收敛进工作区，绝不落在屏幕外。
  let wx = Math.max(8, width - w - 16);
  let wy = Math.max(8, height - h - 48);
  if (settings.winPos && Number.isFinite(settings.winPos.x)) {
    const near = screen.getDisplayMatching({
      x: settings.winPos.x, y: settings.winPos.y, width: w, height: h
    });
    const wa = near.workArea;
    wx = Math.max(wa.x + 4, Math.min(settings.winPos.x, wa.x + wa.width - w - 4));
    wy = Math.max(wa.y + 4, Math.min(settings.winPos.y, wa.y + wa.height - h - 4));
  }
  win = new BrowserWindow({
    width: w,
    height: h,
    x: wx,
    y: wy,
    transparent: true,
    frame: false,
    resizable: false,
    movable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    fullscreenable: false,
    opacity: settings.opacity / 100,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // 毛茸茸在别的窗口工作时也要动，不能被 Chromium 降频
      backgroundThrottling: false,
    },
  });
  // 隐藏/显示时通知渲染层暂停和恢复渲染循环（隐藏时画了也没人看）
  const sendVis = (v) => {
    if (win && !win.isDestroyed()) {
      win.webContents.send(CH.VISIBILITY, v);
      eventBus.emit(TYPE.VISIBILITY, { visible: !!v }, 'window');
    }
  };
  win.on('hide', () => sendVis(false));
  win.on('show', () => sendVis(true));
  // 位置记忆：拖动结束/移动停止时存一次，下次打开还在原地
  // 全屏躲位期间的移动不算用户意愿，不能覆盖原来的位置记忆
  win.on('moved', () => {
    if (fsDocking) return;
    clearTimeout(posSaveTimer); posSaveTimer = setTimeout(rememberWinPos, 400);
  });
  win.setIgnoreMouseEvents(true, { forward: true });
  if (settings.alwaysOnTop) win.setAlwaysOnTop(true, 'screen-saver');
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.on('console-message', (...args) => {
    const msg = args.find((a) => typeof a === 'string' && a.length > 0 && !/^file:|^http/.test(a));
    if (msg) console.log('[renderer]', msg);
  });
}

function createSettingsWindow() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show(); settingsWin.focus(); return;
  }
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  // 卡片式布局：左边分区导航 + 右边内容，需要比原来的单列表单宽一些。
  // 小屏（1366×768 之类）上自动收窄收矮，靠内容区滚动兜住。
  const w = Math.min(860, Math.max(620, width - 120));
  const h = Math.min(780, Math.max(520, height - 90));
  settingsWin = new BrowserWindow({
    width: w, height: h,
    x: Math.max(8, Math.round(width * 0.5) - Math.round(w * 0.5)),
    y: Math.max(8, Math.round(height * 0.5) - Math.round(h * 0.5)),
    frame: false,
    transparent: false,
    alwaysOnTop: true,
    // 设置窗口要留在任务栏：最小化后能从任务栏点回来（宠物主窗口仍然不占任务栏）
    skipTaskbar: false,
    // 自绘标题栏也允许拖边缘缩放；给最小尺寸，避免内容区挤成一条线。
    resizable: true, minWidth: 560, minHeight: 460,
    backgroundColor: tintHex(settings.uiAccent, 0.945),
    webPreferences: {
      preload: path.join(__dirname, 'settings-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  const hash = process.argv.includes('--settings-bottom') ? 'bottom' : undefined;
  settingsWin.loadFile(path.join(__dirname, 'settings.html'), hash ? { hash } : undefined);
  settingsWin.webContents.on('did-finish-load', () => {
    settingsWin.webContents.send(CH.SETTINGS_DATA, settings);
    // 设置页的「宠物」区域一打开就显示当前宠物（和托盘一致）
    settingsWin.webContents.send(CH.PET_ACTIVE, petInfo());
  });
  // 最大化/还原状态同步给标题栏按钮（图标和提示跟着变）
  const sendWinState = () => {
    if (settingsWin && !settingsWin.isDestroyed()) {
      settingsWin.webContents.send(CH.SETTINGS_WIN_STATE, {
        maximized: settingsWin.isMaximized(), minimized: settingsWin.isMinimized()
      });
    }
  };
  settingsWin.on('maximize', sendWinState);
  settingsWin.on('unmaximize', sendWinState);
  settingsWin.on('minimize', sendWinState);
  settingsWin.on('restore', () => {
    if (settingsWin && !settingsWin.isDestroyed()) settingsWin.setAlwaysOnTop(true);
    sendWinState();
  });
  settingsWin.on('closed', () => {
    settingsWin = null;
    // P0-1：设置窗口关闭后同步清空 InputManager 里的引用，别让它拿着已销毁窗口的旧引用。
    if (input) input.setWindows({ settingsWin: null });
  });
  // P0-1：设置窗口创建后立刻同步给 InputManager——settingsFocused() 靠这个引用判断焦点，
  // 不同步的话（v0.3.0 的 bug）在设置窗口里打字会让宠物跟着一起敲键盘。
  if (input) input.setWindows({ settingsWin });
}

function broadcast(data) {
  if (win && !win.isDestroyed()) win.webContents.send(CH.SETTINGS_STATE, data);
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send(CH.SETTINGS_STATE, data);
}

function applySettings(data) {
  const prev = { ...settings };
  settings = { ...settings, ...data };
  saveSettings(settings);

  if (!win || win.isDestroyed()) return;
  // 透明度
  if (prev.opacity !== settings.opacity) win.setOpacity(settings.opacity / 100);
  // 大小（右下角锚定，避免缩放时跳位）；换品种时窗户高度可能变（缅因猫要放长耳朵）
  if (prev.scale !== settings.scale || prev.catSize !== settings.catSize || prev.pattern !== settings.pattern) applyWindowSize();
  // 置顶层级
  // 置顶层级：每次设置变更都重设一次，防止 Windows 全屏切换后层级掉下去
  win.setAlwaysOnTop(!!settings.alwaysOnTop, settings.alwaysOnTop ? 'screen-saver' : 'normal');
  // 全屏躲位开关
  if (prev.fsDodge !== settings.fsDodge) syncFullscreenWatch();
  // 锁定穿透
  if (prev.lock !== settings.lock && settings.lock) win.setIgnoreMouseEvents(true, { forward: true });
  // 开机自启
  if (prev.autoLaunch !== settings.autoLaunch) applyAutoLaunch();
  // 自动检查更新：开/关切换时立刻重排定时器（关掉会清掉 30 秒首发与 6 小时循环）
  if (prev.autoUpdate !== settings.autoUpdate) scheduleAutoUpdate();
  // 隐私快捷键 / 快捷键总开关
  if (prev.hotkeys !== settings.hotkeys || prev.privacyShortcut !== settings.privacyShortcut) syncGlobalShortcuts();
  broadcast(settings);
  refreshTrayMenu();
  // 品种/语言变了，宠物显示名（猫咪 · 缅因猫）也要跟着变，托盘和设置页一起刷新
  if (prev.pattern !== settings.pattern || prev.lang !== settings.lang) broadcastPet();
}

function applyWindowSize() {
  if (!win || win.isDestroyed()) return;
  const { w, h } = sizeOf();
  const b = win.getBounds();
  const display = screen.getDisplayNearestPoint({ x: b.x, y: b.y }).workArea;
  const right = b.x + b.width, bottom = b.y + b.height;
  win.setBounds({
    x: Math.max(display.x, Math.min(right - w, display.x + display.width - w)),
    y: Math.max(display.y, Math.min(bottom - h, display.y + display.height - h)),
    width: w, height: h
  });
}

// ================= 全屏躲位（第三批第 11 条） =================
// 前台出现全屏窗口（游戏 / 视频 / 全屏浏览器）→ 宠物挪到当前屏右下角；
// 退出全屏 → 回到原位置；另有 30 秒看门狗把跑到屏外的窗口收回来。
let fsWatch = null;
let fsDockSaved = null;        // 全屏前的窗口位置，退出后恢复
let fsWatchdog = null;
let fsDocking = false;         // 躲位/回位期间的移动不写进 winPos

function workAreas() {
  return screen.getAllDisplays().map((d) => d.workArea);
}

function dockForFullscreen() {
  if (!win || win.isDestroyed()) return;
  const b = win.getBounds();
  if (!fsDockSaved) fsDockSaved = { x: b.x, y: b.y };
  const area = screen.getDisplayNearestPoint({
    x: b.x + Math.round(b.width / 2), y: b.y + Math.round(b.height / 2)
  }).workArea;
  const target = WinUtils.dockToCorner(area, b.width, b.height, 8);
  fsDocking = true;
  try { win.setBounds(target); } catch (_) { /* 窗口忙时交给看门狗 */ }
}

function restoreFromFullscreen() {
  if (!win || win.isDestroyed()) return;
  const saved = fsDockSaved;
  fsDockSaved = null;
  if (saved) {
    const b = win.getBounds();
    const rect = { x: saved.x, y: saved.y, width: b.width, height: b.height };
    if (WinUtils.visibleIn(rect, workAreas())) {
      try { win.setBounds(rect); } catch (_) { /* 显示器刚拔掉就留在原地 */ }
    }
  }
  fsDocking = false;
  // 全屏独占退出后 Windows 常把置顶层级弄丢，这里重设一次
  if (settings.alwaysOnTop) {
    try { win.setAlwaysOnTop(true, 'screen-saver'); win.moveTop(); } catch (_) { /* ignore */ }
  }
}

// 卡住恢复：窗口完全跑出所有显示器（或被改尺寸到屏外）时收回来
function ensureOnScreen() {
  if (!win || win.isDestroyed() || !win.isVisible()) return;
  const b = win.getBounds();
  if (WinUtils.visibleIn(b, workAreas())) return;
  const area = screen.getDisplayNearestPoint({
    x: b.x + Math.round(b.width / 2), y: b.y + Math.round(b.height / 2)
  }).workArea;
  try { win.setBounds(WinUtils.clampRect(b, area)); } catch (_) { /* ignore */ }
  fsDocking = true; setTimeout(() => { fsDocking = false; }, 600);
  if (fsDockSaved) fsDockSaved = null;
}

function syncFullscreenWatch() {
  const want = process.platform === 'win32' && !!settings.fsDodge && !!win;
  if (want && !fsWatch) {
    fsWatch = new FullscreenWatcher({
      onEnter: dockForFullscreen,
      onExit: restoreFromFullscreen,
      log: (m) => console.log('[fs]', m)
    });
    if (!fsWatch.start()) fsWatch = null;
  } else if (!want && fsWatch) {
    if (fsDockSaved) restoreFromFullscreen();
    fsWatch.stop();
    fsWatch = null;
  }
  if (want && !fsWatchdog) fsWatchdog = setInterval(ensureOnScreen, 30000);
  if (!want && fsWatchdog) { clearInterval(fsWatchdog); fsWatchdog = null; }
}

function applyAutoLaunch() {  try {
    if (!app.isPackaged) return;     // 开发态不写注册表
    app.setLoginItemSettings({ openAtLogin: !!settings.autoLaunch, path: process.execPath });
  } catch (_) { /* ignore */ }
}

let privacyAcc = null;
function registerPrivacyShortcut(notify) {
  const acc = settings.privacyShortcut || 'Control+Alt+P';
  let ok = false;
  try {
    if (privacyAcc) globalShortcut.unregister(privacyAcc);
    privacyAcc = null;
    // 总开关关掉时不再注册任何全局快捷键，按键还给其他软件
    if (settings.hotkeys) {
      ok = globalShortcut.register(acc, () => {
        settings.privacy = !settings.privacy;
        saveSettings({ privacy: settings.privacy });
        if (win && !win.isDestroyed()) win.webContents.send(CH.SHORTCUT, 'privacy');
        broadcast(settings);
        refreshTrayMenu();
      });
    }
  } catch (_) { ok = false; }
  privacyAcc = ok ? acc : null;
  if (notify && settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.webContents.send('shortcut-result', { accelerator: acc, ok, disabled: !settings.hotkeys });
  }
  return ok;
}

// 桌面快捷键总开关（v0.4.1）：Ctrl+Alt+P 隐私 / Ctrl+Alt+L 锁定 / Ctrl+Shift+Q 退出。
// 关掉时全部 unregisterAll，不占别人的键；开着时按当前设置重新注册一遍。
function syncGlobalShortcuts() {
  try { globalShortcut.unregisterAll(); } catch (_) { /* ignore */ }
  privacyAcc = null;
  if (!settings.hotkeys) {
    if (settingsWin && !settingsWin.isDestroyed()) {
      settingsWin.webContents.send('shortcut-result', {
        accelerator: settings.privacyShortcut || 'Control+Alt+P', ok: false, disabled: true
      });
    }
    return false;
  }
  try { globalShortcut.register('Control+Shift+Q', () => app.quit()); } catch (_) { /* ignore */ }
  try { globalShortcut.register('Control+Alt+L', () => toggleLock()); } catch (_) { /* ignore */ }
  registerPrivacyShortcut();
  return true;
}

function createTray() {
  try {
    const iconPath = path.join(__dirname, 'assets', 'tray.png');
    const img = nativeImage.createFromPath(iconPath);
    tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img.resize({ width: 16, height: 16 }));
    refreshTrayMenu();
    tray.setToolTip(tr('trayTip'));
    tray.on('click', () => {
      if (win && !win.isDestroyed()) {
        if (win.isVisible()) win.hide(); else win.show();
      }
    });
  } catch (e) {
    console.error('[pet] 托盘创建失败:', e);
  }
}

function refreshTrayMenu() {
  if (!tray) return;
  const on = (v, label) => (v ? '✓ ' : '') + label;
  // 隐私模式开着时，托盘提示和菜单第一行都要能一眼看出来
  tray.setToolTip(settings.privacy ? tr('trayPrivacyOnTip') : tr('trayTip'));
  // 宠物切换子菜单（v0.3：内置猫咪和柯基；切换不改窗口设置）
  const pets = petManager ? petManager.list() : [];
  const petItems = pets.map((m) => ({
    label: (petManager && petManager.activeId === m.id ? '✓ ' : '') + petLabel(m),
    click: () => switchPet(m.id)
  }));
  tray.setContextMenu(Menu.buildFromTemplate([
    ...(settings.privacy ? [{ label: '🛡 ' + tr('trayPrivacyOn'), enabled: false }] : []),
    { label: tr('trayShowHide'), click: () => {
      if (!win || win.isDestroyed()) return;
      if (win.isVisible()) win.hide(); else win.show();
    }},
    { label: tr('traySettings'), click: () => createSettingsWindow() },
    { type: 'separator' },
    { label: tr('trayPet'), submenu: petItems.length ? petItems : [{ label: '—', enabled: false }] },
    { type: 'separator' },
    { label: on(settings.privacy, `${tr('trayPrivacy')} (${settings.privacyShortcut})`), click: () => togglePrivacy() },
    { label: on(settings.lock, `${tr('trayLock')} (Ctrl+Alt+L)`), click: () => toggleLock() },
    { label: on(settings.showKeyboard, tr('trayKb')), click: () => applySettings({ showKeyboard: !settings.showKeyboard }) },
    { label: on(settings.showMouse, tr('trayMouse')), click: () => applySettings({ showMouse: !settings.showMouse }) },
    { type: 'separator' },
    ...(pendingUpdate ? [{ label: '⤓ ' + tr('trayUpdateReady').replace('{v}', pendingUpdate.version), click: () => openPendingUpdate() }] : []),
    { label: tr('trayUpdate'), click: () => checkUpdate() },
    { label: `${tr('trayQuit')} (Ctrl+Shift+Q)`, click: () => app.quit() }
  ]));
}

// 切换宠物：托盘菜单 -> PetPackageManager 记录 -> 向渲染层下发新 manifest。
// v0.3.1 起 activePetId 延迟写盘（persist:false）；v0.3.2 起失败回滚由渲染层
// 统一执行并回报最终结果（见 registerIpc 里的 PET_LOAD_RESULT 处理器）。
let pendingPetSwitch = null;   // { prevId, newId, resent } 当前未确认的切换
let petLoadFailRetried = null; // 启动首装失败后已重发过一次备胎，防止两个坏宠物互踢死循环

// 当前宠物信息（设置窗口和托盘共用同一份数据，保证两处显示一致）
function petInfo(extra) {
  if (!petManager) return { activeId: null, pets: [] };
  const pets = petManager.list().map((m) => ({
    id: m.id, name: petLabel(m), breedName: petName(m), species: petSpecies(m)
  }));
  return Object.assign({ activeId: petManager.activeId, pets }, extra || {});
}
// 宠物状态变化广播：宠物窗口与设置窗口都收，各自刷新显示
function broadcastPet(extra) {
  if (!petManager) return null;          // 启动早期还没扫完宠物包，不发空列表
  const info = petInfo(extra);
  if (win && !win.isDestroyed()) win.webContents.send(CH.PET_ACTIVE, info);
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send(CH.PET_ACTIVE, info);
  return info;
}
function switchPet(id) {
  if (!petManager) return false;
  const prevId = petManager.activeId;
  const active = petManager.setActive(id, { persist: false });
  if (!active) {
    // 未登记的 id（设置窗口传错/被篡改）：什么都不改，只回报失败
    broadcastPet({ error: 'unknown-pet', failedId: id });
    return false;
  }
  pendingPetSwitch = { prevId, newId: id, resent: false };
  // v0.3.6：拉长过的宠物多留顶部空间，避免耳朵被裁掉
  petHeadroom = headroomOf();
  applyWindowSize();
  if (win && !win.isDestroyed()) {
    win.webContents.send(CH.PET_LOAD, { manifest: active.manifest });
  } else {
    // 窗口不在（比如托盘切换时窗口被销毁）：没有渲染层确认，直接按成功处理
    pendingPetSwitch = null;
    petManager.saveInstalled();
    broadcastPet();
  }
  refreshTrayMenu();
  return true;
}

// 渲染层装载结果回报（v0.3.2 起移入 registerIpc，统一走 senderOk/guard 校验）：
// 回滚责任单一化——渲染层是唯一的回滚执行者，每次装载只报一次最终结果：
//  - 成功：{ ok:true, id }；
//  - 失败：{ ok:false, id, error, rolledBack, activeId }，activeId 是渲染层
//    实际恢复出的宠物（恢复不了则为 null）。主进程只处理这条最终结果，
//    以 activeId 回滚并落盘；仅当 rolledBack=false（渲染层确实恢复不了）
//    时才重发旧宠物一次，不再产生重复回滚/重复 mount。

function togglePrivacy() {
  settings.privacy = !settings.privacy;
  saveSettings({ privacy: settings.privacy });
  if (win && !win.isDestroyed()) win.webContents.send(CH.SHORTCUT, 'privacy');
  broadcast(settings);
  refreshTrayMenu();
}
function toggleLock() {
  settings.lock = !settings.lock;
  saveSettings({ lock: settings.lock });
  if (settings.lock && win && !win.isDestroyed()) win.setIgnoreMouseEvents(true, { forward: true });
  if (win && !win.isDestroyed()) win.webContents.send(CH.SHORTCUT, 'lock');
  broadcast(settings);
  refreshTrayMenu();
}

// 第 7 条：行为参数「演示一下」。不写设置、不进撤销栈；用标准事件临时跑一次，
// 2 秒后自动结束。真实输入由渲染层 PetHost 立即打断（见 pet-host.js）。
let demoTimer = null;
function applyDemo(kind) {
  if (!win || win.isDestroyed()) return;
  const token = String(Date.now()) + Math.random().toString(36).slice(2, 7);
  const start = TYPE.DEMO;
  eventBus.emit(start, { kind, token, end: false }, 'settings-demo');
  if (demoTimer) clearTimeout(demoTimer);
  demoTimer = setTimeout(() => {
    demoTimer = null;
    if (win && !win.isDestroyed()) {
      win.webContents.send(CH.EVENT, {
        type: TYPE.DEMO, timestamp: Date.now(), source: 'settings-demo',
        payload: { kind, token, end: true }
      });
    }
  }, 2000);
}

// ================= 标准事件转发 =================
// InputManager 发出的标准事件统一转发到宠物渲染层；渲染层里的 PetRuntime
// 再分发给当前宠物的 Adapter。隐私截断发生在 InputManager（源头）。
eventBus.onAny((event) => {
  if (win && !win.isDestroyed()) win.webContents.send(CH.EVENT, event);
});

function registerIpc() {
  // 发送者校验：只接受本应用两个窗口的 webContents 发来的 IPC。
  // 外部页面/其它窗口无法通过这两个通道控制宠物或改设置。
  const senderOk = (e) => {
    const wc = e && e.sender;
    if (!wc || wc.isDestroyed()) return false;
    if (win && !win.isDestroyed() && wc === win.webContents) return true;
    if (settingsWin && !settingsWin.isDestroyed() && wc === settingsWin.webContents) return true;
    return false;
  };
  const guard = (handler) => (event, ...args) => {
    if (!senderOk(event)) {
      console.warn('[ipc] 拒绝来自未知发送者的请求:', event && event.type);
      return;
    }
    // 返回值要透传：invoke/handle 的通道（如 export-config / pet:list）靠它回结果
    return handler(event, ...args);
  };

  // 设置窗口：宠物列表（和托盘菜单同一份 PetPackageManager 数据）
  ipcMain.handle(CH.PET_LIST, guard(() => petInfo()));
  // 设置窗口：切换宠物——直接复用 switchPet（托盘走的就是这一套，不另立逻辑）
  ipcMain.on(CH.PET_SWITCH, guard((_event, id) => {
    if (typeof id === 'string') switchPet(id);
  }));

  // 宠物装载结果回报（v0.3.2：同样走 guard，只有本应用窗口能报告）。
  // 只处理每次装载的最终结果；回滚已在渲染层完成，这里只负责落盘与兜底重发。
  ipcMain.on(CH.PET_LOAD_RESULT, guard((_event, res) => {
    if (!petManager) return;
    const ok = !!(res && res.ok);
    const id = res && typeof res.id === 'string' ? res.id : null;
    const pending = pendingPetSwitch;

    // 切换流程中的确认：只有目标宠物本人回报成功才持久化
    if (pending && ok && id === pending.newId) {
      pendingPetSwitch = null;
      petManager.saveInstalled();
      refreshTrayMenu();
      broadcastPet();
      return;
    }
    // 切换流程中的最终失败（id 必须是当前切换目标本人；陈旧报告直接忽略，
    // 防止快速切换时旧结果污染新状态）：回滚激活记录。
    // 回滚目标优先用渲染层实际恢复出的宠物（res.activeId），保证
    // installed-pets.json、托盘与用户看到的宠物三者一致。
    if (pending && !ok && id === pending.newId) {
      const restoredId = res && typeof res.activeId === 'string' ? res.activeId : null;
      petManager.revertActive(restoredId || pending.prevId);
      pendingPetSwitch = null;
      refreshTrayMenu();
      // 渲染层明确说恢复不了（rolledBack=false）才重发旧宠物兜底，只发一次；
      // 渲染层已恢复（rolledBack=true）时重发只会造成重复 mount。
      if (res && !res.rolledBack && !pending.resent && win && !win.isDestroyed()) {
        pending.resent = true;
        const prev = petManager.getActive();
        if (prev && prev.manifest.id !== id) {
          win.webContents.send(CH.PET_LOAD, { manifest: prev.manifest });
        }
      }
      // 设置窗口据此提示切换失败（activeId 是回滚后的真实宠物）
      broadcastPet({ error: (res && res.error) || 'load-failed', failedId: id });
      return;
    }
    // 有未决切换时，其余报告都是陈旧的（渲染层串行化后按序到达），忽略
    if (pending) return;
    // 无未决切换的成功回报（启动首装）：激活记录本来就已写盘，无需动作
    if (ok) return;
    // 启动首装失败（不在切换流程里）：激活 ID 不应指向装载失败的宠物，
    // 换一只备胎重发一次；只重发一次，避免两只坏宠物互踢。
    if (id && petManager.activeId === id && petLoadFailRetried !== id) {
      petLoadFailRetried = id;
      const fb = petManager.revertActive(null);
      if (fb && fb.manifest.id !== id && win && !win.isDestroyed()) {
        win.webContents.send(CH.PET_LOAD, { manifest: fb.manifest });
      }
    }
  }));

  ipcMain.on(CH.SET_INTERACTIVE, guard((_event, interactive) => {
    if (!win || win.isDestroyed()) return;
    if (settings.lock) { win.setIgnoreMouseEvents(true, { forward: true }); return; }
    win.setIgnoreMouseEvents(interactive !== true, { forward: true });
  }));

  ipcMain.on(CH.SET_SETTING, guard((_event, key, value) => {
    const clean = sanitizeSettings({ [String(key == null ? '' : key)]: value });
    if (Object.keys(clean).length) applySettings(clean);
  }));
  ipcMain.on(CH.SAVE_SETTINGS, guard((_event, data) => saveSettings(sanitizeSettings(data))));
  ipcMain.on(CH.APPLY_SETTINGS, guard((_event, data) => {
    const clean = sanitizeSettings(data);
    if (Object.keys(clean).length) applySettings(clean);
  }));
  ipcMain.on(CH.CLOSE_SETTINGS, guard(() => { if (settingsWin && !settingsWin.isDestroyed()) settingsWin.close(); }));
  ipcMain.on(CH.OPEN_SETTINGS, guard(() => createSettingsWindow()));
  ipcMain.on(CH.REGISTER_SHORTCUT, guard((_event, acc) => {
    const prev = settings.privacyShortcut;
    const next = String(acc || '').trim().slice(0, 48);
    // 先校验快捷键格式，别把乱字符串喂给 globalShortcut
    if (!next || !/^[A-Za-z0-9+]+$/.test(next) || !globalShortcut.isAccelerator(next)) {
      if (settingsWin && !settingsWin.isDestroyed()) {
        settingsWin.webContents.send('shortcut-result', { accelerator: next, ok: false });
      }
      return;
    }
    settings.privacyShortcut = next;
    const ok = registerPrivacyShortcut(true);
    if (!ok) {
      settings.privacyShortcut = prev;
      registerPrivacyShortcut(false);
    }
    saveSettings({ privacyShortcut: settings.privacyShortcut });
    broadcast(settings);
    refreshTrayMenu();
  }));

  // 猫窗口拖动：按下猫身时记录起点（用全局物理坐标）
  ipcMain.on(CH.DRAG_BEGIN, guard(() => { if (input) input.beginPetDrag(); }));
  ipcMain.on(CH.DRAG_END, guard(() => {
    if (input) input.endPetDrag();
    clearTimeout(posSaveTimer);
    rememberWinPos();
  }));

  ipcMain.on(CH.DRAG_SETTINGS, guard(() => { if (input) input.beginSettingsDrag(); }));
  ipcMain.on(CH.MIN_SETTINGS, guard(() => {
    if (!settingsWin || settingsWin.isDestroyed()) return;
    // 置顶窗口在部分 Windows 版本上最小化会卡成「看不见但还在最上层」，
    // 先摘掉置顶再最小化，恢复时（restore）再挂回去。
    settingsWin.setAlwaysOnTop(false);
    settingsWin.minimize();
  }));
  ipcMain.on(CH.TOGGLE_MAX_SETTINGS, guard(() => {
    if (!settingsWin || settingsWin.isDestroyed()) return;
    if (settingsWin.isMaximized()) settingsWin.unmaximize(); else settingsWin.maximize();
  }));
  ipcMain.on(CH.MARK_UPDATE_SEEN, guard((_e, version) => {
    const v = String(version || '').slice(0, 32);
    if (v && settings.lastSeenVersion !== v) {
      saveSettings({ lastSeenVersion: v });
      broadcast(settings);
    }
  }));

  ipcMain.on(CH.CHECK_UPDATE, guard(() => checkUpdate()));
  ipcMain.on(CH.OPEN_FEEDBACK, guard(() => shell.openExternal(REPO_URL + '/issues')));
  ipcMain.on(CH.OPEN_MAIL, guard(() => openFeedbackMail()));
  ipcMain.on(CH.APP_QUIT, guard(() => app.quit()));

  // ================= 配置导入导出 =================
  // 导出整套设置为 JSON（可发给朋友）；导入时过白名单，只接受认识的字段。
  ipcMain.handle(CH.EXPORT_CONFIG, guard(async () => {
    try {
      const r = await dialog.showSaveDialog(settingsWin && !settingsWin.isDestroyed() ? settingsWin : undefined, {
        title: tr('cfgExportTitle'),
        defaultPath: 'maorongrong-config.json',
        filters: [{ name: 'JSON', extensions: ['json'] }]
      });
      if (r.canceled || !r.filePath) return { ok: false, canceled: true };
      const data = {
        app: 'maorongrong', kind: 'config', version: app.getVersion(),
        exportedAt: new Date().toISOString(),
        settings: sanitizeSettings(settings)
      };
      fs.writeFileSync(r.filePath, JSON.stringify(data, null, 2));
      return { ok: true, path: r.filePath };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    }
  }));
  ipcMain.handle(CH.IMPORT_CONFIG, guard(async () => {
    try {
      const r = await dialog.showOpenDialog(settingsWin && !settingsWin.isDestroyed() ? settingsWin : undefined, {
        title: tr('cfgImportTitle'),
        properties: ['openFile'],
        filters: [{ name: 'JSON', extensions: ['json'] }]
      });
      if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
      const data = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8'));
      const raw = (data && typeof data === 'object' && data.settings && typeof data.settings === 'object')
        ? data.settings : data;
      const clean = sanitizeSettings(raw);
      delete clean.winPos;                       // 位置是个人桌面环境，不跟着配置走
      if (!Object.keys(clean).length) return { ok: false, error: 'no-valid-keys' };
      applySettings(clean);
      return { ok: true, count: Object.keys(clean).length };
    } catch (e) {
      return { ok: false, error: String(e && e.message ? e.message : e) };
    }
  }));
  ipcMain.handle(CH.GET_TYPING_COUNT, guard(() => ({ count: typeCount, enabled: !!settings.typingStats })));
  // 第 4 条：关于页版本 + 构建指纹（源码运行 found=false → 显示开发版）
  ipcMain.handle(CH.GET_BUILD_INFO, guard(() => {
    const info = BuildInfo.readBuildInfo(__dirname);
    const remote = latestManifest;
    return {
      version: app.getVersion(),
      sha8: info.found ? info.sha8 : '',
      kind: info.kind,
      dev: !app.isPackaged || !info.found,
      // 关于页更新公告：只有版本确实比当前新、且没看过才算未读
      notes: remote ? String(remote.notes || '') : '',
      published: remote ? String(remote.published || '') : '',
      remoteVersion: remote ? String(remote.version || '') : '',
      unread: !!(remote && newerVersion(remote.version, app.getVersion())
        && settings.lastSeenVersion !== remote.version)
    };
  }));
  // 关于页：打开该页时才请求一次公告（不做后台定时联网），失败则用上次缓存
  ipcMain.handle(CH.GET_UPDATE_NOTES, guard(async () => {
    try { await fetchUpdateManifest(); } catch (_) { /* 离线时静默 */ }
    const remote = latestManifest;
    return {
      notes: remote ? String(remote.notes || '') : '',
      published: remote ? String(remote.published || '') : '',
      remoteVersion: remote ? String(remote.version || '') : '',
      unread: !!(remote && newerVersion(remote.version, app.getVersion())
        && settings.lastSeenVersion !== remote.version)
    };
  }));
  // 第 5/6 条：撤销与恢复默认
  ipcMain.handle(CH.UNDO_SETTINGS, guard(() => undoSettings()));
  ipcMain.handle(CH.RESET_SETTINGS, guard((_e, keys) => resetSettings(keys)));
  // 第 7 条：演示不写盘、不进设置；只往当前窗口发一次带 demo 标记的标准事件。
  ipcMain.on(CH.DEMO_BEHAVIOR, guard((_e, kind) => {
    const k = String(kind || '');
    if (!['sleep', 'pet', 'typing', 'personality'].includes(k)) return;
    applyDemo(k);
  }));
}

// 位置记忆：猫下次打开还要在原地（多显示器下按最近显示器恢复）
let posSaveTimer = null;
function rememberWinPos() {
  if (!win || win.isDestroyed()) return;
  const b = win.getBounds();
  saveSettings({ winPos: { x: b.x, y: b.y } });
}

// 检查更新：只在用户主动点击时请求一次发布清单，确认后才下载；绝不自动安装。
// 执行清单第 1 条：读 latest.json → 比版本 → 下载 → sha256 校验 → 不符删包报错。
const UPDATE_MANIFEST_API = 'https://api.github.com/repos/071721/maorongrong/contents/latest.json';
const UPDATE_MANIFEST_RAW = 'https://raw.githubusercontent.com/071721/maorongrong/main/latest.json';
const UPDATE_TIMEOUT = 12000;
const DOWNLOAD_TIMEOUT = 180000;
// 最近一次拿到的发布清单：关于页显示本次更新内容/未读提示用，失败时保留旧值。
let latestManifest = null;

function httpsGetBuffer(url, redirects, timeoutMs) {
  return new Promise((resolve, reject) => {
    const hops = redirects || 0;
    if (hops > 5) return reject(new Error('too many redirects'));
    let target;
    try { target = new URL(url); } catch (e) { return reject(e); }
    if (target.protocol !== 'https:') return reject(new Error('only https is allowed'));
    const req = https.get(target, {
      headers: {
        'User-Agent': 'maorongrong-update-check',
        'Accept': 'application/vnd.github+json, application/octet-stream'
      },
      timeout: timeoutMs || UPDATE_TIMEOUT
    }, (res) => {
      const code = res.statusCode || 0;
      if (code >= 300 && code < 400 && res.headers.location) {
        res.resume();
        let next;
        try { next = new URL(res.headers.location, target).toString(); } catch (e) { return reject(e); }
        return httpsGetBuffer(next, hops + 1, timeoutMs).then(resolve, reject);
      }
      if (code !== 200) {
        res.resume();
        return reject(new Error('HTTP ' + code));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

async function fetchUpdateManifest() {
  // 优先 GitHub Contents API（与现有检查更新同一 host），失败再退 raw。
  try {
    const buf = await httpsGetBuffer(UPDATE_MANIFEST_API, 0, UPDATE_TIMEOUT);
    const json = JSON.parse(buf.toString('utf8'));
    if (!json || typeof json.content !== 'string') throw new Error('contents response has no content');
    const text = Buffer.from(json.content.replace(/\s/g, ''), 'base64').toString('utf8');
    const manifest = Verify.parseManifest(text);
    latestManifest = manifest;
    return manifest;
  } catch (apiErr) {
    const buf = await httpsGetBuffer(UPDATE_MANIFEST_RAW, 0, UPDATE_TIMEOUT);
    const manifest = Verify.parseManifest(buf.toString('utf8'));
    latestManifest = manifest;
    return manifest;
  }
}
function newerVersion(latest, current) {
  const parse = (v) => String(v).split(/[.\-]/).map((x) => parseInt(x, 10) || 0);
  const a = parse(latest), b = parse(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) > (b[i] || 0)) return true;
    if ((a[i] || 0) < (b[i] || 0)) return false;
  }
  return false;
}
// 只有在便携版里（exe 与 resources/app 都在）才允许「重启并更新」；
// 源码运行时仍可下载校验，但不能把更新覆盖到项目源码上。
function isInstalledApp() {
  const exe = path.basename(process.execPath).toLowerCase();
  const appPath = app.getAppPath().toLowerCase();
  return exe === '毛茸茸.exe' && appPath.endsWith(path.join('resources', 'app').toLowerCase());
}

// 退出后由独立进程替换源码：只动 resources/app，不碰 node_modules 与用户设置。
function restartAndUpdate(zipPath, sha256, published) {
  const appDir = app.getAppPath();
  const appRoot = path.resolve(appDir, '..', '..');
  const exe = path.join(appRoot, '毛茸茸.exe');
  const updater = path.join(appDir, 'src', 'main', 'updater.js');
  if (!fs.existsSync(updater) || !fs.existsSync(exe) || !fs.existsSync(zipPath)) {
    showUpdateError(tr('updateFail'), 'updater or package missing');
    return;
  }
  try {
    const env = Object.assign({}, process.env);
    env.ELECTRON_RUN_AS_NODE = '1';  // 让 Electron 运行时以纯 Node 模式跑 updater
    const child = spawn(process.execPath, [
      updater, '--zip', zipPath, '--app', appDir,
      '--pid', String(process.pid), '--exe', exe,
      '--sha', String(sha256 || ''), '--published', String(published || '')
    ], { cwd: appRoot, env, detached: true, stdio: 'ignore' });
    child.unref();
    app.exit(0);
  } catch (e) {
    showUpdateError(tr('updateDiskFail'), e && e.message || e);
  }
}

// 第三批第 14 条：反馈邮件。用 mailto 打开系统邮件客户端，预填收件人/版本/指纹/系统。
// 收件人是用户在 v0.4.1 提供的正式反馈邮箱，硬编码在程序里没有问题。
const FEEDBACK_EMAIL = 'baimob349@gmail.com';
function openFeedbackMail() {
  let sha = '';
  try {
    const info = BuildInfo.readBuildInfo(__dirname);
    sha = info && info.found ? info.sha8 : '';
  } catch (_) { /* 源码运行没有指纹 */ }
  const version = app.getVersion();
  const subject = tr('feedbackMailSubject').replace('{v}', version);
  const body = tr('feedbackMailBody')
    .replace('{v}', version)
    .replace('{sha}', sha || tr('buildDev'))
    .replace('{os}', os.type() + ' ' + os.release() + ' / ' + process.arch)
    .replace('{lang}', currentLang());
  const url = 'mailto:' + FEEDBACK_EMAIL + '?subject=' + encodeURIComponent(subject)
    + '&body=' + encodeURIComponent(body);
  try { shell.openExternal(url); } catch (e) {
    showUpdateError(tr('feedbackMailFail'), e && e.message || e);
  }
}

// 更新失败统一出口：显示原因，并给「复制错误信息」按钮，方便直接贴给我们。
async function showUpdateError(message, detail) {
  const text = [String(message || ''), String(detail || '')].filter(Boolean).join('\n');
  let choice = { response: 1 };
  try {
    choice = await dialog.showMessageBox({
      type: 'warning', title: tr('checkUpdateBtn'),
      message: String(message || tr('updateFail')),
      detail: String(detail || ''),
      buttons: [tr('updateCopyError'), tr('aboutOk')], defaultId: 1
    });
  } catch (_) { /* 弹窗失败不影响返回结果 */ }
  if (choice.response === 0) {
    try { clipboard.writeText(text); } catch (_) { /* 剪贴板不可用时静默 */ }
  }
}

// ================= 自动更新（第三批第 13 条） =================
// 与手动「检查更新」共用同一套清单/校验逻辑，区别只在：静默、不弹确认、
// 下载校验通过后只写 pendingUpdate，等用户在托盘/关于页点一下才重启安装。
let autoUpdateTimer = null;
let autoUpdateLoop = null;
let pendingUpdate = null;   // { file, sha256, published, version }

function scheduleAutoUpdate() {
  if (autoUpdateTimer) { clearTimeout(autoUpdateTimer); autoUpdateTimer = null; }
  if (autoUpdateLoop) { clearInterval(autoUpdateLoop); autoUpdateLoop = null; }
  if (!settings.autoUpdate) return;
  // 启动 30 秒后查一次（避开启动高峰），之后每 6 小时一次
  autoUpdateTimer = setTimeout(async () => {
    autoUpdateTimer = null;
    await autoCheckUpdate();
    if (settings.autoUpdate && !autoUpdateLoop) {
      autoUpdateLoop = setInterval(autoCheckUpdate, 6 * 60 * 60 * 1000);
    }
  }, 30000);
}

async function prepareUpdate(manifest) {
  let buf;
  try {
    buf = await httpsGetBuffer(Verify.downloadUrl(manifest, REPO_URL), 0, DOWNLOAD_TIMEOUT);
  } catch (e) {
    e.code = e.code || 'net';
    throw e;
  }
  let tmpFile;
  try {
    const tmpDir = path.join(app.getPath('temp'), 'maorongrong-update');
    fs.mkdirSync(tmpDir, { recursive: true });
    tmpFile = path.join(tmpDir, path.basename(manifest.assets.win64.file));
    try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch (_) { /* 旧残留覆盖即可 */ }
    fs.writeFileSync(tmpFile, buf);
  } catch (e) {
    e.code = 'disk';
    throw e;
  }
  const result = Verify.verifyBuffer(fs.readFileSync(tmpFile), manifest.assets.win64);
  if (!result.ok) {
    try { fs.unlinkSync(tmpFile); } catch (_) { /* 已尽力删除 */ }
    const err = new Error(result.reason === 'sha256'
      ? 'sha256 mismatch: expected ' + result.expected + ', got ' + result.actual
      : 'size mismatch: expected ' + result.expected + ', got ' + result.actual);
    err.code = 'verify';
    throw err;
  }
  return tmpFile;
}

async function autoCheckUpdate() {
  if (!settings.autoUpdate || pendingUpdate) return;
  try {
    const manifest = await fetchUpdateManifest();
    if (!newerVersion(manifest.version, app.getVersion())) return;
    const file = await prepareUpdate(manifest);
    pendingUpdate = {
      file,
      sha256: manifest.assets.win64.sha256,
      published: manifest.published,
      version: manifest.version
    };
    notifyUpdateReady(pendingUpdate);
    refreshTrayMenu();
  } catch (e) {
    // 自动检查失败不打扰用户（离线/证书/DNS 都算正常情况），只记日志
    console.log('[update] auto check failed:', e && e.message || e);
  }
}

function notifyUpdateReady(p) {
  try {
    if (!Notification.isSupported()) return;
    const n = new Notification({
      title: tr('appName'),
      body: tr('updateReadyNote').replace('{v}', p.version)
    });
    n.on('click', () => openPendingUpdate());
    n.show();
  } catch (_) { /* 通知失败就只靠托盘入口 */ }
}

function openPendingUpdate() {
  if (!pendingUpdate) return;
  const p = pendingUpdate;
  pendingUpdate = null;
  const installed = isInstalledApp();
  const buttons = installed
    ? [tr('updateRestart'), tr('openUpdateFolder'), tr('updateLater')]
    : [tr('openUpdateFolder'), tr('updateLater')];
  dialog.showMessageBox({
    type: 'info', title: tr('checkUpdateBtn'),
    message: tr('updateReadyTitle').replace('{v}', p.version),
    detail: p.file + '\n\n' + tr('updateVerifiedHint'),
    buttons, defaultId: 0
  }).then((r) => {
    if (installed && r.response === 0) {
      restartAndUpdate(p.file, p.sha256, p.published);
    } else if (r.response === 0 || (installed && r.response === 1)) {
      shell.showItemInFolder(p.file);
    } else {
      pendingUpdate = p;   // 选了「稍后」：留在托盘里，下次还能点
      refreshTrayMenu();
    }
  }).catch(() => { pendingUpdate = p; });
}

async function checkUpdate() {
  try {
    const manifest = await fetchUpdateManifest();
    if (!newerVersion(manifest.version, app.getVersion())) {
      dialog.showMessageBox({
        type: 'info', title: tr('appName'),
        message: tr('updateLatest').replace('{v}', app.getVersion()),
        buttons: [tr('aboutOk')], defaultId: 0
      });
      return;
    }
    const choice = await dialog.showMessageBox({
      type: 'info', title: tr('checkUpdateBtn'),
      message: tr('updateFound').replace('{v}', manifest.version),
      detail: String(manifest.notes || '').slice(0, 600),
      buttons: [tr('updateDownload'), tr('updateLater')], defaultId: 0
    });
    if (choice.response !== 0) return;

    // 下载到临时目录，不落安装目录；校验失败立刻删掉。
    let buf;
    try {
      buf = await httpsGetBuffer(Verify.downloadUrl(manifest, REPO_URL), 0, DOWNLOAD_TIMEOUT);
    } catch (e) {
      await showUpdateError(tr('updateNetFail'), e && e.message || e);
      return;
    }
    // 下载完成后落到临时目录（绝不落安装目录）；写盘失败单独报磁盘原因。
    let tmpDir, tmpFile;
    try {
      tmpDir = path.join(app.getPath('temp'), 'maorongrong-update');
      fs.mkdirSync(tmpDir, { recursive: true });
      tmpFile = path.join(tmpDir, path.basename(manifest.assets.win64.file));
      try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch (e) { /* 旧残留覆盖即可 */ }
      fs.writeFileSync(tmpFile, buf);
    } catch (e) {
      await showUpdateError(tr('updateDiskFail'), e && e.message || e);
      return;
    }

    // 从磁盘读回校验：写盘出错也算坏包，一律删除。
    const result = Verify.verifyBuffer(fs.readFileSync(tmpFile), manifest.assets.win64);
    if (!result.ok) {
      try { fs.unlinkSync(tmpFile); } catch (e) { /* 已尽力删除 */ }
      await showUpdateError(tr('updateVerifyFail'), result.reason === 'sha256'
        ? 'sha256 mismatch: expected ' + result.expected + ', got ' + result.actual
        : 'size mismatch: expected ' + result.expected + ', got ' + result.actual);
      return;
    }
    // 校验通过才出现「重启并更新」按钮；源码运行时只给手动路径，避免覆盖项目源码。
    const installed = isInstalledApp();
    const buttons = installed
      ? [tr('updateRestart'), tr('openUpdateFolder'), tr('updateLater')]
      : [tr('openUpdateFolder'), tr('updateLater')];
    const done = await dialog.showMessageBox({
      type: 'info', title: tr('checkUpdateBtn'),
      message: tr('updateVerified'),
      detail: tmpFile + '\n\n' + tr('updateVerifiedHint'),
      buttons, defaultId: 0
    });
    if (installed && done.response === 0) {
      restartAndUpdate(tmpFile, manifest.assets.win64.sha256, manifest.published);
    } else if (done.response === 0 || (installed && done.response === 1)) {
      shell.showItemInFolder(tmpFile);
    }
  } catch (e) {
    await showUpdateError(tr('updateFail'), e && e.message || e);
  }
}

app.whenReady().then(() => {
  loadSettings();
  loadTypeCount();
  // 内置宠物包扫描 + 校验（校验失败的直接跳过，不让坏 manifest 拖垮启动）
  petManager = new PetPackageManager(app.getPath('userData'));
  petManager.scan();
  if (!petManager.getActive()) {
    console.error('[pet] 没有任何可用的内置宠物，退出');
    app.quit();
    return;
  }
  petHeadroom = headroomOf();
  createWindow();
  createTray();
  registerIpc();
  // 输入统一由 InputManager 管理；键盘钩子启动失败要告诉渲染层
  input = new InputManager({
    eventBus,
    win,
    settingsWin,
    getSettings: () => settings,
    bumpTypeCount
  });
  try {
    input.start();
  } catch (err) {
    if (win && !win.isDestroyed()) {
      win.webContents.send(CH.KEY_ERROR, String(err && err.message ? err.message : err));
    }
  }
  win.webContents.on('did-finish-load', () => {
    win.webContents.send(CH.SETTINGS_DATA, settings);
    win.webContents.send(CH.SETTINGS_STATE, settings);
    // 宠物清单：渲染层 PetHost 拿到后才挂载对应 Adapter
    const active = petManager.getActive();
    if (active) win.webContents.send(CH.PET_LOAD, { manifest: active.manifest });
    // 当前宠物（托盘、设置页共用）
    win.webContents.send(CH.PET_ACTIVE, petInfo());
  });
  syncGlobalShortcuts();
  applyAutoLaunch();
  syncFullscreenWatch();
  scheduleAutoUpdate();
  if (process.argv.includes('--settings')) createSettingsWindow();   // 调试：直接打开设置
});

app.on('window-all-closed', () => {
  if (input) input.stop();
  app.quit();
});

app.on('before-quit', () => {
  if (typeCountTimer) saveTypeCount();
  rememberWinPos();
  if (fsWatch) { fsWatch.stop(); fsWatch = null; }
  if (fsWatchdog) { clearInterval(fsWatchdog); fsWatchdog = null; }
  if (autoUpdateTimer) { clearTimeout(autoUpdateTimer); autoUpdateTimer = null; }
  // InputManager.stop() 内部已 stop()+destroy() 全局键盘钩子；这里再兜底 stop 一次，
  // 确保即使启动失败或某条退出路径没走到 stop()，也不会留下未释放的钩子。
  try {
    const { uIOhook } = require('uiohook-napi');
    if (uIOhook) uIOhook.stop();
  } catch (_) { /* ignore */ }
  if (input) input.stop();
  eventBus.clear();
  globalShortcut.unregisterAll();
  if (tray) tray.destroy();
});
