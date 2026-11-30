/* v0.4.0 体验修复的离屏测试桩：记录 settings.js 发出的 IPC 调用与回调。 */
const { contextBridge } = require('electron');

const DEFAULTS = {
  fur: '#1c1c1c', iris: '#c9d97d', irisR: '#c9d97d', oddEyes: false, furName: '黑猫',
  pattern: 'solid', fur2: '', fur3: '', earColor: '', earInner: '#d8a3ae',
  tailColor: '', pawColor: '', pupilColor: '', pupilColorR: '', furCustoms: [],
  armEdge: 1, armEdgeColor: '', glintShow: true, glintX: -100, glintY: -45, glintSize: 100,
  opacity: 100, scale: 'normal', catSize: 100, sleepMin: 5, whiteEdge: true,
  showKeyboard: true, showMouse: true, mouseLeft: true, highlight: true, holdKey: true,
  eyeFollow: true, gameFollow: false, showLetters: false, showMuzzle: true,
  kbColor: '#33363a', kbHiColor: '#f2a851', mouseColor: '#f4f0e1', mouseHiColor: '#f0a35a',
  lock: false, green: false, privacy: false, showTypedLetter: true, privacyBadge: true,
  lightweight: false, lang: 'zh-CN', uiAccent: '#5ec8a6',
  privacyShortcut: 'Control+Alt+P', typingStats: false, alwaysOnTop: true, autoLaunch: false,
  lastSeenVersion: ''
};
const PETS = [
  { id: 'official.cat.default', name: '猫咪', breedName: '猫咪', species: 'cat' },
  { id: 'official.bengal.default', name: '豹猫', breedName: '豹猫', species: 'cat' },
  { id: 'official.corgi.default', name: '柯基', breedName: '柯基', species: 'dog' },
  { id: 'official.shiba.default', name: '柴犬', breedName: '柴犬', species: 'dog' }
];

let stateCb = null, petCb = null;
const calls = { applied: [], demo: [], win: [], seen: [] };

contextBridge.exposeInMainWorld('cat', {
  getSettings: (cb) => setTimeout(() => cb({ ...DEFAULTS }), 0),
  onState: (cb) => { stateCb = cb; },
  onPetActive: (cb) => { petCb = cb; },
  applySettings: (patch) => calls.applied.push(patch),
  saveSettings: () => {},
  registerShortcut: () => {},
  onShortcutResult: () => {},
  closeSettings: () => {},
  dragSettings: () => {},
  minSettings: () => calls.win.push('min'),
  toggleMaxSettings: () => calls.win.push('max'),
  onWinState: (cb) => window.__winState = cb,
  checkUpdate: () => {},
  openFeedback: () => {},
  getTypingCount: () => Promise.resolve({ count: 12, enabled: true }),
  getBuildInfo: () => Promise.resolve({ version: '0.4.0', sha8: '12345678', dev: false,
    notes: '测试更新内容', remoteVersion: '0.4.0', unread: true }),
  getUpdateNotes: () => Promise.resolve({ notes: '测试更新内容', published: '2026-11-30',
    remoteVersion: '0.4.0', unread: true }),
  markUpdateSeen: (v) => calls.seen.push(v),
  undoSettings: () => Promise.resolve({ ok: false }),
  resetSettings: () => Promise.resolve({ ok: false }),
  demoBehavior: (kind) => calls.demo.push(kind),
  exportConfig: () => Promise.resolve({ ok: true }),
  importConfig: () => Promise.resolve({ ok: true }),
  getPets: () => Promise.resolve({ activeId: 'official.cat.default', pets: PETS }),
  switchPet: (id) => calls.applied.push({ switched: id }),
  getCalls: () => JSON.parse(JSON.stringify(calls)),
  resetCalls: (key) => { calls[key] = []; },
  // 测试驱动：模拟主进程广播
  emitState: (patch) => stateCb && stateCb(patch),
  emitPet: (info) => petCb && petCb(info)
});
