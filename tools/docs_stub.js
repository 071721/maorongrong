/* 文档截图用的设置页桩：只负责把「当前设置」和「宠物列表」喂给 settings.js，
   语言和宠物名按 URL 上的 ?lang= 切换（重拍 docs/ 里的多语言截图用，不碰真实配置）。 */
const { contextBridge } = require('electron');

const LANG = (() => {
  const m = /[?&]lang=([^&]+)/.exec(String(location.search || ''));
  return m ? decodeURIComponent(m[1]) : 'zh-CN';
})();

const PET_NAMES = {
  'zh-CN': ['猫咪', '无毛猫', '豹猫', '布偶猫', '阿比西尼亚猫', '柯基', '柴犬', '哈士奇', '金毛', '萨摩耶', '边牧', '澳牧', '德牧', '中华田园犬', '贵宾犬', '比熊犬'],
  'zh-TW': ['貓咪', '無毛貓', '豹貓', '布偶貓', '阿比西尼亞貓', '柯基', '柴犬', '哈士奇', '金毛', '薩摩耶', '邊牧', '澳牧', '德牧', '中華田園犬', '貴賓犬', '比熊犬'],
  en: ['Cat', 'Sphynx', 'Bengal', 'Ragdoll', 'Abyssinian', 'Corgi', 'Shiba Inu', 'Husky', 'Golden Retriever', 'Samoyed', 'Border Collie', 'Australian Shepherd', 'German Shepherd', 'Chinese Rural Dog', 'Poodle', 'Bichon Frise'],
  ja: ['ねこ', 'スフィンクス', 'ベンガル', 'ラグドール', 'アビシニアン', 'コーギー', 'シベリアン', 'ハスキー', 'ゴールデンレトリバー', 'サモエド', 'ボーダーコリー', 'オーストラリアン・シェパード', 'ジャーマン・シェパード', 'チャイナ・ラブラドール', 'プードル', 'ビション・フリーゼ'],
  ko: ['고양이', '스핑크스', '벵골', '래그돌', '아비시니안', '코기', '시바견', '허스키', '골든 리트리버', '사모예드', '보더콜리', '호주 셰퍼드', '저먼 셰퍼드', '중국 토종개', '푸들', '비숑 프리제']
};

const DEFAULTS = {
  fur: '#1c1c1c', iris: '#c9d97d', irisR: '#c9d97d', oddEyes: false, furName: '黑猫',
  pattern: 'solid', marks: [], fur2: '', fur3: '', earColor: '', earInner: '#d8a3ae',
  tailColor: '', pawColor: '', chestColor: '', pupilColor: '', pupilColorR: '', furCustoms: [],
  armEdge: 1, armEdgeColor: '',
  glintShow: true, glintX: -100, glintY: -45, glintSize: 100,
  opacity: 100, scale: 'normal', catSize: 100, sleepMin: 5, whiteEdge: true,
  showKeyboard: true, showMouse: true, mouseLeft: true,
  highlight: true, holdKey: true, eyeFollow: true, gameFollow: false,
  showLetters: false, showMuzzle: true,
  kbColor: '#33363a', kbHiColor: '#f2a851',
  mouseColor: '#f4f0e1', mouseHiColor: '#f0a35a',
  lock: false, lockPet: false, fsDodge: true, hotkeys: true, green: false, privacy: false,
  showTypedLetter: true, privacyBadge: true,
  lightweight: false, lang: LANG, uiAccent: '#5ec8a6',
  privacyShortcut: 'Control+Alt+P', typingStats: false, alwaysOnTop: true, autoLaunch: false, desktopShortcut: false,
  autoUpdate: false, lastSeenVersion: '',
  followRange: 100, keySound: false, keyVolume: 60, hoverFade: false, earFold: 'off',
  // v0.4.3 A 级
  clickBubble: false, gameLowFps: true, autoBlind: false, obsSource: false, obsPort: 27421
};

const names = PET_NAMES[LANG] || PET_NAMES['zh-CN'];
const PETS = [
  { id: 'official.cat.default', name: names[0], breedName: names[0], species: 'cat' },
  { id: 'official.sphynx.default', name: names[1], breedName: names[1], species: 'cat' },
  { id: 'official.bengal.default', name: names[2], breedName: names[2], species: 'cat' },
  { id: 'official.ragdoll.default', name: names[3], breedName: names[3], species: 'cat' },
  { id: 'official.abyssinian.default', name: names[4], breedName: names[4], species: 'cat' },
  { id: 'official.corgi.default', name: names[5], breedName: names[5], species: 'dog' },
  { id: 'official.shiba.default', name: names[6], breedName: names[6], species: 'dog' },
  { id: 'official.husky.default', name: names[7], breedName: names[7], species: 'dog' },
  { id: 'official.golden.default', name: names[8], breedName: names[8], species: 'dog' },
  { id: 'official.samoyed.default', name: names[9], breedName: names[9], species: 'dog' },
  { id: 'official.bordercollie.default', name: names[10], breedName: names[10], species: 'dog' },
  { id: 'official.australian.default', name: names[11], breedName: names[11], species: 'dog' },
  { id: 'official.germanshepherd.default', name: names[12], breedName: names[12], species: 'dog' },
  { id: 'official.rural.default', name: names[13], breedName: names[13], species: 'dog' },
  { id: 'official.poodle.default', name: names[14], breedName: names[14], species: 'dog' },
  { id: 'official.bichon.default', name: names[15], breedName: names[15], species: 'dog' }
];

contextBridge.exposeInMainWorld('cat', {
  getSettings: (cb) => setTimeout(() => cb({ ...DEFAULTS }), 5),
  onState: () => {},
  onShortcutResult: () => {},
  saveSettings: () => {},
  applySettings: () => {},
  registerShortcut: () => {},
  closeSettings: () => {},
  dragSettings: () => {},
  checkUpdate: () => {},
  openFeedback: () => {},
  openMail: () => {},
  getTypingCount: () => Promise.resolve({ count: 1284, enabled: true }),
  exportConfig: () => Promise.resolve({ ok: true }),
  importConfig: () => Promise.resolve({ ok: true }),
  getPets: () => Promise.resolve({ activeId: 'official.cat.default', pets: PETS }),
  switchPet: () => {},
  onPetActive: () => {}
});
