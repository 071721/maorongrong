/* 仅用于本地验证：给 index.html 一个假的 window.cat，用指定参数离屏渲染猫，
   用来检查眼睛高光的夹取/大小。用法:
   electron tools/glint_shot.js gx gy size out.png  */
const { contextBridge } = require('electron');
const p = JSON.parse(process.env.TEST_PROPS || '{}');
const noop = () => {};
contextBridge.exposeInMainWorld('cat', {
  getSettings: (cb) => cb(Object.assign({
    fur: '#1c1c1c', iris: '#c9d97d', irisR: '#c9d97d', oddEyes: false,
    opacity: 100, scale: 'normal', sleepMin: 0, whiteEdge: true,
    showKeyboard: true, showMouse: true, mouseLeft: true, highlight: true, holdKey: true,
    gameFollow: false, showLetters: false, showMuzzle: true,
    glintShow: true, glintX: -60, glintY: -35, glintSize: 100, uiAccent: '#5ec8a6',
    kbColor: '#33363a', kbHiColor: '#f2a851', mouseColor: '#f4f0e1', mouseHiColor: '#f0a35a',
    privacy: false, showTypedLetter: true, privacyBadge: true, lock: false, green: false
  }, p)),
  onState: noop, onKey: noop, onKeyError: noop, onWheel: noop, onMouseMove: noop,
  setInteractive: noop, openSettings: noop, dragBegin: noop, dragEnd: noop
});
