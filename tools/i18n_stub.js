/* 仅用于本地验证：给 settings.html 一个假的 window.cat，并把语言强制成 TEST_LANG */
const { contextBridge } = require('electron');
const lang = process.env.TEST_LANG || 'ja';
contextBridge.exposeInMainWorld('cat', {
  getSettings: (cb) => cb({
    lang,
    opacity: 100, scale: 'normal', catSize: 100, sleepMin: 5,
    fur: '#1c1c1c', furName: 'x', iris: '#c9d97d', irisR: '#c9d97d', oddEyes: false,
    glintShow: true, glintX: -100, glintY: -45, glintSize: 100,
    uiAccent: process.env.TEST_ACCENT || '#5ec8a6', showMuzzle: true, whiteEdge: true,
    showKeyboard: true, showMouse: true, mouseLeft: true, highlight: true, holdKey: true,
    gameFollow: false, showLetters: false,
    kbColor: '#33363a', kbHiColor: '#f2a851', mouseColor: '#f4f0e1', mouseHiColor: '#f0a35a',
    lock: false, alwaysOnTop: true, green: false, autoLaunch: false, autoUpdate: true,
    privacy: false, showTypedLetter: true, privacyBadge: true,
    privacyShortcut: 'Control+Alt+P'
  }),
  onState: () => {},
  applySettings: () => {},
  registerShortcut: () => {},
  onShortcutResult: () => {},
  dragSettings: () => {},
  closeSettings: () => {}
});
