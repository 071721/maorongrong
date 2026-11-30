'use strict';
/* 执行清单第 6 条：所有设置的唯一默认值来源。
   主进程初始化、设置页「恢复默认」、撤销栈基线都读这里，避免多份表漂移。
   UMD：主进程 require，渲染层（设置页）通过 script 标签或 IPC 使用。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRRDefaults = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const DEFAULTS = {
    // 外观
    lang: 'zh-CN',
    fur: '#1c1c1c', iris: '#c9d97d', irisR: '#c9d97d', oddEyes: false, furName: '黑猫',
    pattern: 'solid',
    fur2: '', fur3: '',
    earColor: '', earInner: '#d8a3ae', tailColor: '', pawColor: '',
    pupilColor: '', pupilColorR: '', armEdge: 1, armEdgeColor: '',
    furCustoms: [],
    scale: 'normal', catSize: 100, opacity: 100,
    sleepMin: 5, whiteEdge: true,
    showSettingsHandle: false, showMuzzle: true,
    glintShow: true, glintX: -100, glintY: -45, glintSize: 100,
    uiAccent: '#5ec8a6',
    // 键盘和鼠标
    showKeyboard: true, showMouse: true, mouseLeft: true,
    highlight: true, holdKey: true, eyeFollow: true, gameFollow: false,
    showLetters: false,
    followRange: 100, keySound: false, keyVolume: 60, hoverFade: false,
    earFold: 'off',
    kbColor: '#33363a', kbHiColor: '#f2a851',
    mouseColor: '#f4f0e1', mouseHiColor: '#f0a35a',
    // 窗口和启动
    lock: false, lockPet: false, alwaysOnTop: true, fsDodge: true, green: false, autoLaunch: false,
    // hotkeys：桌面全局快捷键总开关（Ctrl+Alt+P / Ctrl+Alt+L / Ctrl+Shift+Q）
    hotkeys: true,
    // autoUpdate 默认关：默认不联网是写进文案的承诺，用户主动开启后才后台查更新
    autoUpdate: false, lightweight: false,
    // 关于页已看过的更新公告版本（留空表示还没看过任何版本）
    lastSeenVersion: '',
    // 隐私
    privacy: false, showTypedLetter: true, privacyBadge: true,
    privacyShortcut: 'Control+Alt+P',
    activeKeysOnly: false, activeKeys: [], typingStats: false,
    winPos: null
  };

  function clone() { return JSON.parse(JSON.stringify(DEFAULTS)); }

  // 单项恢复默认：只在 key 存在于表里时返回补丁，避免把未知字段写进去。
  function patchFor(key) {
    return Object.prototype.hasOwnProperty.call(DEFAULTS, key)
      ? { [key]: clone()[key] } : null;
  }

  return { DEFAULTS, clone, patchFor };
});
