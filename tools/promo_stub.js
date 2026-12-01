'use strict';
/* 宣传片录制专用桩：给 index.html 一个可控的 window.cat / window.__test。
   与 glint_stub 的区别：可以在录制过程中推送设置（隐私模式等），并能按 JSON 覆盖初始设置。
   TEST_PROPS 支持：
     adapter: 'cat' | 'corgi' | 'sphynx' | 'bengal' | 'ragdoll' | 'abyssinian'
     settings: { ...覆盖默认设置 } */
const { contextBridge } = require('electron');
const p = JSON.parse(process.env.TEST_PROPS || '{}');
// 桌面全景需要同一进程里并存 7 只不同宠物：TEST_PROPS 是进程级环境变量，改不了每窗各异，
// 所以再认一个 webPreferences.additionalArguments 传进来的 --pet=<adapter>。
const ARG_PET = (() => {
  const a = (process.argv || []).find((s) => s.indexOf('--pet=') === 0);
  return a ? a.slice(6) : null;
})();
const ARG_SETTINGS = (() => {
  const a = (process.argv || []).find((s) => s.indexOf('--settings=') === 0);
  if (!a) return null;
  try { return JSON.parse(decodeURIComponent(a.slice(11))); } catch (_) { return null; }
})();

const ADAPTERS = {
  cat: { id: 'official.cat.default', adapter: 'cat' },
  corgi: { id: 'official.corgi.default', adapter: 'corgi' },
  // 四只猫是 feline 工厂的四个实例，manifest.runtime.adapter 必须是具体 id（sphynx/bengal/…），
  // 写 'feline' 会在 PetHost 里找不到实现（工厂本身不是 adapter）。
  sphynx: { id: 'official.sphynx.default', adapter: 'sphynx' },
  bengal: { id: 'official.bengal.default', adapter: 'bengal' },
  ragdoll: { id: 'official.ragdoll.default', adapter: 'ragdoll' },
  abyssinian: { id: 'official.abyssinian.default', adapter: 'abyssinian' }
};
const a = ADAPTERS[ARG_PET || p.adapter] || ADAPTERS.cat;
const manifest = {
  manifestVersion: 1, id: a.id, name: { 'zh-CN': '毛茸茸' }, version: '1.0.0',
  author: 'promo', runtime: { adapter: a.adapter, minVersion: '0.3.0' },
  appearance: { type: 'svg' }, animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
};

let settings = Object.assign({
  fur: '#1c1c1c', iris: '#c9d97d', irisR: '#c9d97d', oddEyes: false,
  opacity: 100, scale: 'normal', catSize: 100, sleepMin: 0, whiteEdge: true,
  showKeyboard: true, showMouse: true, mouseLeft: true, highlight: true, holdKey: true,
  gameFollow: false, showLetters: false, showMuzzle: true, showSettingsHandle: false,
  glintShow: true, glintX: -60, glintY: -35, glintSize: 100, uiAccent: '#5ec8a6',
  kbColor: '#33363a', kbHiColor: '#f2a851', mouseColor: '#f4f0e1', mouseHiColor: '#f0a35a',
  privacy: false, showTypedLetter: true, privacyBadge: true, lock: false, green: false,
  keyboardLayout: 'compact', clickBubble: true, earFold: 'off', hoverFade: false,
  activeKeysOnly: false, keySound: false, keyVolume: 0
}, p.settings || {}, ARG_SETTINGS || {});

let stateCb = null;
let eventCb = null;
let loadCb = null;

contextBridge.exposeInMainWorld('__test', {
  emitEvent: (json) => { if (eventCb) { try { eventCb(JSON.parse(json)); } catch (e) { console.error(e); } } },
  setState: (json) => { const d = JSON.parse(json); Object.assign(settings, d); if (stateCb) stateCb(d); },
  settingsJson: () => JSON.stringify(settings),
  remount: () => { if (loadCb) loadCb({ manifest }); }
});

contextBridge.exposeInMainWorld('cat', {
  getSettings: (cb) => cb(Object.assign({}, settings)),
  onState: (cb) => { stateCb = cb; },
  onKeyError: () => {}, onShortcut: () => {}, onVisibility: () => {},
  onEvent: (cb) => { eventCb = cb; },
  onPetLoad: (cb) => { loadCb = cb; setTimeout(() => cb({ manifest }), 50); },
  petLoadResult: () => {},
  setInteractive: () => {}, openSettings: () => {}, dragBegin: () => {}, dragEnd: () => {},
  checkUpdate: () => {}, saveSettings: () => {}, setSetting: () => {}, quit: () => {},
  applySettings: (patch) => { Object.assign(settings, patch || {}); if (stateCb) stateCb(patch || {}); }
});
