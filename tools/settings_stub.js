/* 设置页测试桩：把 settings-preload 的 window.cat 换成一个可控假实现。
   用于离屏验证「宠物」区域（列表、切换、回报、失败提示）。 */
const { contextBridge } = require('electron');

const DEFAULTS = {
  fur: '#1c1c1c', iris: '#c9d97d', irisR: '#c9d97d', oddEyes: false, furName: '黑猫',
  pattern: 'solid', fur2: '', fur3: '', earColor: '', earInner: '#d8a3ae',
  tailColor: '', pawColor: '', pupilColor: '', pupilColorR: '', furCustoms: [],
  armEdge: 1, armEdgeColor: '',
  glintShow: true, glintX: -100, glintY: -45, glintSize: 100,
  opacity: 100, scale: 'normal', catSize: 100, sleepMin: 5, whiteEdge: true,
  showKeyboard: true, showMouse: true, mouseLeft: true,
  highlight: true, holdKey: true, eyeFollow: true, gameFollow: false,
  showLetters: false, showMuzzle: true,
  kbColor: '#33363a', kbHiColor: '#f2a851',
  mouseColor: '#f4f0e1', mouseHiColor: '#f0a35a',
  lock: false, green: false, privacy: false,
  showTypedLetter: true, privacyBadge: true,
  lightweight: false, lang: 'zh-CN', uiAccent: '#5ec8a6',
  privacyShortcut: 'Control+Alt+P', typingStats: false, alwaysOnTop: true, autoLaunch: false
};

const PETS = [
  { id: 'official.cat.default', name: '猫咪', breedName: '猫咪', species: 'cat' },
  { id: 'official.corgi.default', name: '狗狗 · 柯基', breedName: '柯基', species: 'dog' },
  { id: 'official.sphynx.default', name: '猫咪 · 无毛猫', breedName: '无毛猫', species: 'cat' },
  { id: 'official.bengal.default', name: '猫咪 · 豹猫', breedName: '豹猫', species: 'cat' },
  { id: 'official.ragdoll.default', name: '猫咪 · 布偶猫', breedName: '布偶猫', species: 'cat' },
  { id: 'official.abyssinian.default', name: '猫咪 · 阿比西尼亚猫', breedName: '阿比西尼亚猫', species: 'cat' },
  { id: 'official.shiba.default', name: '狗狗 · 柴犬', breedName: '柴犬', species: 'dog' },
  { id: 'official.husky.default', name: '狗狗 · 哈士奇', breedName: '哈士奇', species: 'dog' },
  { id: 'official.golden.default', name: '狗狗 · 金毛', breedName: '金毛', species: 'dog' },
  { id: 'official.samoyed.default', name: '狗狗 · 萨摩耶', breedName: '萨摩耶', species: 'dog' },
  { id: 'official.bordercollie.default', name: '狗狗 · 边牧', breedName: '边牧', species: 'dog' },
  { id: 'official.australian.default', name: '狗狗 · 澳牧', breedName: '澳牧', species: 'dog' },
  { id: 'official.germanshepherd.default', name: '狗狗 · 德牧', breedName: '德牧', species: 'dog' },
  { id: 'official.rural.default', name: '狗狗 · 中华田园犬', breedName: '中华田园犬', species: 'dog' },
  { id: 'official.poodle.default', name: '狗狗 · 贵宾犬', breedName: '贵宾犬', species: 'dog' },
  { id: 'official.bichon.default', name: '狗狗 · 比熊犬', breedName: '比熊犬', species: 'dog' }
];
const state = { switched: [], applied: [], activeCb: null };

contextBridge.exposeInMainWorld('cat', {
  getSettings: (cb) => setTimeout(() => cb({ ...DEFAULTS }), 5),
  onState: () => {},
  onShortcutResult: () => {},
  saveSettings: () => {},
  applySettings: (p) => { state.applied.push(p); },
  registerShortcut: () => {},
  closeSettings: () => {},
  dragSettings: () => {},
  checkUpdate: () => {},
  openFeedback: () => {},
  getTypingCount: () => Promise.resolve({ count: 0, enabled: false }),
  exportConfig: () => Promise.resolve({ ok: true }),
  importConfig: () => Promise.resolve({ ok: true }),
  getPets: () => Promise.resolve({ activeId: 'official.cat.default', pets: PETS }),
  switchPet: (id) => { state.switched.push(id); },
  onPetActive: (cb) => { state.activeCb = cb; }
});

contextBridge.exposeInMainWorld('__stub', {
  switchedJson: () => JSON.stringify(state.switched),
  pushActiveJson: (json) => { if (state.activeCb) state.activeCb(JSON.parse(json)); },
  appliedJson: () => JSON.stringify(state.applied)
});
