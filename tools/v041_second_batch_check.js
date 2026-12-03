// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.5 小只清单第二批（6-10）+ 命名规范方案 A 静态契约测试。
   用法：electron tools/v041_second_batch_check.js  */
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
  const host = read('src/renderer/core/pet-host.js');
  const idx = read('index.html');
  const cat = read('src/renderer/adapters/cat/cat-adapter.js');
  const fel = read('src/renderer/adapters/feline/feline-adapter.js');
  const I18N = require(path.join(ROOT, 'i18n.js'));
  const LANGS = Object.keys(I18N.dict);

  // ---- 6：跟随幅度 ----
  check('B1 跟随幅度默认 100（默认值唯一来源）', /followRange:\s*100/.test(defs), null);
  check('B2 跟随幅度白名单 0-200', /followRange:\s*\[0,\s*200\]/.test(mj), null);
  check('B3 猫咪与通用猫适配器都按幅度缩放瞳孔跟随',
    /followK\(\)/.test(cat) && /followRange/.test(cat) && /followRange/.test(fel), null);
  check('B4 设置页有跟随幅度滑条并实时回写',
    /id="followRange"/.test(html) && /\$\('followRange'\)\.addEventListener\('input'/.test(sj), null);

  // ---- 7：按键声音 ----
  check('B5 按键声音默认关、音量 60', /keySound:\s*false/.test(defs) && /keyVolume:\s*60/.test(defs), null);
  check('B6 按键声音/音量进 IPC 白名单',
    /'keySound'/.test(mj) && /keyVolume:\s*\[0,\s*100\]/.test(mj), null);
  check('B7 渲染层用 Web Audio 合成咔嗒声（不新增音频资源）',
    /_keyClick\(\)/.test(host) && /AudioContext/.test(host) && /KEYBOARD_ACTIVITY/.test(host), null);
  check('B8 设置页有开关与音量滑条，音量行随开关显隐',
    /id="keySound"/.test(html) && /id="keyVolume"/.test(html)
    && /keyVolumeRow/.test(sj) && /keyVolumeRow/.test(html), null);

  // ---- 8：悬停变透明 ----
  check('B9 悬停变透明默认关', /hoverFade:\s*false/.test(defs), null);
  check('B10 用 body class + CSS 只对绘制区域生效',
    /classList\.toggle\('pet-hover'/.test(host) && /body\.pet-hover .pet-stage > svg:hover/.test(idx), null);
  check('B11 设置页有悬停开关', /id="hoverFade"/.test(html) && /'hoverFade'/.test(sj), null);

  // ---- 9：折耳 ----
  check('B12 折耳默认 off，白名单四档',
    /earFold:\s*'off'/.test(defs) && /earFold:\s*vEnum\(\['off',\s*'left',\s*'right',\s*'both'\]\)/.test(mj), null);
  check('B13 猫咪与通用猫适配器都按耳根压缩折耳，缅因猫固定造型不折',
    /foldScale\('L'\)/.test(cat) && /pattern === 'mainecoon'/.test(cat)
    && /0\.48/.test(cat) && /foldOf\('L'\)/.test(fel) && /def\.groom/.test(fel), null);
  check('B14 设置页折耳四档下拉，狗与缅因猫不显示',
    /id="earFold"/.test(html) && /<option value="both"/.test(html)
    && /furSection/.test(sj), null);

  // ---- 10：火焰重点色 ----
  check('B15 FURS 追加火焰重点色预设（point + 橘耳尾 + 蓝眼）',
    /fur:\s*'#f3e2c8'/.test(sj) && /earColor:\s*'#c97a42'/.test(sj)
    && /iris:\s*'#5f92c9'/.test(sj) && /pattern:\s*'point'/.test(sj), null);
  const furLists = LANGS.map((l) => (I18N.dict[l].fur || []));
  check('B16 五语花色名称都是 14 个且末位是火焰重点色',
    furLists.every((a) => a.length === 14)
    && /火焰重点色/.test(furLists[LANGS.indexOf('zh-CN')][13] || ''), furLists.map((a) => a.length));

  // ---- 命名规范方案 A ----
  const want = {
    'zh-CN': { secProps: '道具', grpBreed: '我的宠物', grpFloat: '体型与显示', grpLook: '界面', grpFur: '花色', grpFollow: '跟随与演示', pattern: '纹理' },
    'zh-TW': { secProps: '道具', grpBreed: '我的寵物', grpFloat: '體型與顯示', grpLook: '介面', grpFur: '花色', grpFollow: '跟隨與演示', pattern: '紋理' },
    ja: { secProps: '小物', grpBreed: 'マイペット', grpFloat: '大きさと表示', grpLook: 'UI', grpFur: '柄', grpFollow: '追従とデモ', pattern: 'テクスチャ' },
    en: { secProps: 'Props', grpBreed: 'My pets', grpFloat: 'Size & display', grpLook: 'Interface', grpFur: 'Coat', grpFollow: 'Follow & demos', pattern: 'Texture' },
    ko: { secProps: '소품', grpBreed: '내 펫', grpFloat: '크기와 표시', grpLook: '인터페이스', grpFur: '무늬', grpFollow: '따라가기와 데모', pattern: '텍스처' }
  };
  const bad = [];
  LANGS.forEach((l) => {
    Object.keys(want[l] || {}).forEach((k) => {
      if (I18N.dict[l].t[k] !== want[l][k]) bad.push(l + '.' + k + '=' + I18N.dict[l].t[k]);
    });
  });
  check('B17 五语分区名按方案 A 改名（含「界面」留在外观）', bad.length === 0, bad);

  const oldWords = ['种类 / 花色', '悬浮层', '跟随行为', '语言与主题', 'Kind / coat', '品種 / 柄', '플로팅 레이어'];
  const leftovers = oldWords.filter((w) => LANGS.some((l) => {
    const t = I18N.dict[l].t;
    return Object.keys(t).some((k) => typeof t[k] === 'string' && t[k] === w);
  }));
  check('B18 旧分区名不再出现在任何语言', leftovers.length === 0, leftovers);

  // v0.6.0 Batch 1：外观区隐藏条件从「狗或缅因猫」扩成「非猫（狗/第三方）或缅因猫」，
  // 断言改成认 nonCat，仍然确认缅因猫会隐藏花色区。
  check('B19 缅因猫是独立宠物项：卡片不加花色后缀，外观区隐藏并给固定说明',
    /T\('breedMaine'\)/.test(sj) && !/\+ *T\('catFurSuffix'\)/.test(sj)
    && /id="maineHint"/.test(html) && /\((dog|nonCat) \|\| maine\)/.test(sj), null);
  check('B20 缅因猫退出时恢复进入前的猫咪外观（独立外观记忆）',
    /snapshotCatLook\(\)/.test(sj) && /restoreCatLook\(\)/.test(sj) && /catLookBackup/.test(sj), null);

  console.log('v0.5 第二批 + 命名规范：' + pass + ' 项通过，' + fail + ' 项失败');
  app.exit(fail ? 1 : 0);
});
