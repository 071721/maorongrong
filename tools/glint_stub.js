/* 仅用于本地验证：给 index.html 一个假的 window.cat，用指定参数离屏渲染宠物。
   v0.3 渲染端需要 onPetLoad 才会挂载宠物；TEST_MANIFEST 可指定 adapter。
   挂载后可用 window.__emitEvent(event) 注入标准事件（模拟打字等）。 */
const { contextBridge } = require('electron');
const p = JSON.parse(process.env.TEST_PROPS || '{}');
const manifest = JSON.parse(process.env.TEST_MANIFEST ||
  '{"manifestVersion":1,"id":"official.cat.default","name":{"zh-CN":"毛茸茸"},"version":"1.0.0","author":"t","runtime":{"adapter":"cat","minVersion":"0.3.0"},"appearance":{"type":"svg"},"animations":{"idle":{"type":"native"}},"capabilities":["keyboard.activity"]}');
const behaviors = JSON.parse(process.env.TEST_BEHAVIORS || 'null');
const noop = () => {};
let eventCb = null;
const loadResults = [];   // v0.3.2：收集渲染层向主进程回报的装载结果（测试断言用）
contextBridge.exposeInMainWorld('__test', {
  emitEvent: (json) => { if (eventCb) { try { eventCb(JSON.parse(json)); } catch (e) { console.error(e); } } },
  loadResultsJson: () => JSON.stringify(loadResults),
  clearLoadResults: () => { loadResults.length = 0; }
});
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
  onState: noop, onKeyError: noop, onShortcut: noop, onVisibility: noop,
  onEvent: (cb) => { eventCb = cb; },
  onPetLoad: (cb) => setTimeout(() => cb({ manifest, behaviors }), 50),
  petLoadResult: (r) => { loadResults.push(r); },
  setInteractive: noop, openSettings: noop, dragBegin: noop, dragEnd: noop,
  checkUpdate: noop, saveSettings: noop, setSetting: noop, quit: noop
});
