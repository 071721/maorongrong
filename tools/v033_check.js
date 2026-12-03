// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.3.3 回归（离屏）：
   1) 缅因猫品种切换外观残留（含"缅因猫状态重挂载后再切普通品种"这条真实故障路径）
   2) 宠物画布互斥（首装柯基时 #pet-cat 静态标记不得残留）
   3) 设置页「宠物」区域：列表 / 当前宠物 / 切换请求 / 回报 / 失败提示
   用法: electron tools/v033_check.js
   原有 v03 / v031 / v031_privacy / v032 测试保持原样不动。 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 240) : ''}`);
};

const CAT_MANIFEST = {
  manifestVersion: 1, id: 'official.cat.default', name: { 'zh-CN': '猫咪' }, version: '1.0.0',
  author: 't', runtime: { adapter: 'cat', minVersion: '0.3.0' }, appearance: { type: 'svg' },
  animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
};
const CORGI_MANIFEST = Object.assign({}, CAT_MANIFEST, {
  id: 'official.corgi.default', name: { 'zh-CN': '柯基' }, runtime: { adapter: 'corgi', minVersion: '0.3.0' }
});

// index.html 里读形状 + 容器显隐
const READ_SHAPE = `(() => {
  const d = (id, i) => document.querySelector('#' + id).children[i].getAttribute('d');
  const stages = Array.from(document.querySelectorAll('.pet-stage'));
  return {
    pattern: window.__mrrHost.settings.pattern,
    earL: d('ear-L', 0), earLi: d('ear-L', 1), earR: d('ear-R', 0), earRi: d('ear-R', 1),
    tail: document.querySelector('#tail .tail-stroke').getAttribute('d'),
    tailW: document.querySelector('#tail .tail-stroke').getAttribute('stroke-width'),
    footL: document.getElementById('pawB-L').getAttribute('cx') + ',' + document.getElementById('pawB-L').getAttribute('cy'),
    footR: document.getElementById('pawB-R').getAttribute('cx') + ',' + document.getElementById('pawB-R').getAttribute('cy'),
    rootT: document.getElementById('cat-root').getAttribute('transform'),
    chest: document.getElementById('mc-fur-body').getAttribute('opacity'),
    visibleStages: stages.filter((el) => el.style.display !== 'none').map((el) => el.id)
  };
})()`;

const SET_PATTERN = (p) => `(() => {
  const h = window.__mrrHost;
  const prev = Object.assign({}, h.settings);
  h.settings.pattern = ${JSON.stringify(p)};
  const a = h.runtime.adapter;
  if (a && a.onSettingsChanged) a.onSettingsChanged(prev);
  return true;
})()`;

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  // ================= A. 主进程侧静态检查 =================
  {
    const main = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
    check('A1: pet:list 走 invoke/handle 且经过 guard 发送者校验',
      /ipcMain\.handle\(CH\.PET_LIST,\s*guard\(/.test(main), 'main.js');
    check('A2: pet:switch 复用 switchPet（不另立切换逻辑）且经过 guard',
      /ipcMain\.on\(CH\.PET_SWITCH,\s*guard\([^)]*\)\s*=>\s*\{[\s\S]{0,200}?switchPet\(id\)/.test(main), 'main.js');
    check('A3: 宠物显示名由 petLabel 统一生成（狗带品种后缀，缅因猫独立显示「缅因猫」）',
      /function petLabel\(/.test(main) && /breedMaine/.test(main)
      && /petLabel\(m\)/.test(main), 'main.js');
    check('A4: 切换成功/失败都会广播 pet:active（两处显示一致）',
      (main.match(/broadcastPet\(/g) || []).length >= 5, 'count=' + (main.match(/broadcastPet\(/g) || []).length);
    check('A5: guard 返回值透传（invoke 通道能拿到结果）',
      /return handler\(event, \.\.\.args\);/.test(main), 'main.js');
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'pets/official/cat/manifest.json'), 'utf8'));
    check('A6: 猫咪名称为「猫咪」，不再用应用名代替',
      manifest.name['zh-CN'] === '猫咪' && manifest.name.en === undefined
      && manifest.name['en-US'] === 'Cat', JSON.stringify(manifest.name));
    const i18n = require(path.join(ROOT, 'i18n.js'));
    const langs = ['zh-CN', 'zh-TW', 'ja', 'en', 'ko'];
    const needKeys = ['secPet', 'petSwitchFailed', 'breedMaine', 'petState', 'petUse', 'petInUse',
      'subPet', 'subLook', 'subProps', 'subTyping', 'subWindow', 'subPrivacy', 'subHelp',
      'grpCast', 'grpFloat', 'grpLook', 'grpFur', 'grpEyes', 'grpFollow', 'grpPropLook',
      'grpWindow', 'grpStart', 'grpPrivacy', 'grpShortcut', 'grpFaq', 'grpConfig', 'grpFeedback'];
    const missing = [];
    langs.forEach((l) => needKeys.forEach((k) => {
      if (!i18n.dict[l].t[k]) missing.push(l + ':' + k);
    }));
    check('A7: 五种语言都齐卡片式设置页的新文案（分区副标题/分组/角色卡片）',
      missing.length === 0, 'missing=' + missing.join(','));
    const ch = require(path.join(ROOT, 'src/main/channels.js'));
    const preload = fs.readFileSync(path.join(ROOT, 'settings-preload.js'), 'utf8');
    check('A8: 设置页 preload 暴露 getPets/switchPet/onPetActive',
      /getPets:\s*\(\)\s*=>\s*ipcRenderer\.invoke\('pet:list'\)/.test(preload)
      && /switchPet:\s*\(id\)\s*=>\s*ipcRenderer\.send\('pet:switch'/.test(preload)
      && /onPetActive:\s*\(cb\)\s*=>\s*ipcRenderer\.on\('pet:active'/.test(preload), 'settings-preload.js');
    check('A9: preload 里的字符串与 channels.js 常量一致',
      ch.PET_LIST === 'pet:list' && ch.PET_SWITCH === 'pet:switch' && ch.PET_ACTIVE === 'pet:active',
      JSON.stringify({ list: ch.PET_LIST, sw: ch.PET_SWITCH, active: ch.PET_ACTIVE }));
    const corsvg = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    check('A10: 柯基重设计保留了 Adapter 依赖的全部锚点 id',
      ['cg-torso', 'cg-tail', 'cg-bodyg', 'cg-feet', 'cg-pawB-L', 'cg-pawB-R',
        'cg-armL-body', 'cg-armR-body', 'cg-pawL', 'cg-pawR', 'cg-head',
        'cg-earL', 'cg-earR', 'cg-eyeL', 'cg-eyeR', 'cg-glintL', 'cg-glintR', 'cg-tongue']
        .every((id) => corsvg.includes('id="' + id + '"')), 'index.html');
  }

  // ================= B. 渲染端：品种形状 =================
  const win = new BrowserWindow({
    x: -2200, y: 0, width: 380, height: 500, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  win.webContents.on('console-message', (...args) => {
    const msg = args.find((a) => typeof a === 'string' && a.length > 0 && !/^file:|^http|Security Warning/.test(a));
    if (msg && /error|失败|Cannot/.test(msg)) console.log('[renderer]', String(msg).slice(0, 200));
  });
  await win.loadFile(path.join(ROOT, 'index.html'));
  await new Promise((r) => setTimeout(r, 1500));

  const js = (code) => win.webContents.executeJavaScript(code)
    .catch((e) => { console.log('SCRIPT-ERROR:', String(e && e.message || e).slice(0, 300)); return null; });
  const shape = () => js(READ_SHAPE);
  const setPattern = (p) => js(SET_PATTERN(p)).then(() => new Promise((r) => setTimeout(r, 90)));
  const eqShape = (a, b, keys) => keys.every((k) => a[k] === b[k]);
  const SHAPE_KEYS = ['earL', 'earLi', 'earR', 'earRi', 'tail', 'tailW', 'footL', 'footR', 'rootT', 'chest'];

  const base = await shape();
  check('B1: 基线（普通猫）形状已就绪', base && /^M 252 150/.test(base.earL) && base.chest === '0',
    base && base.earL.slice(0, 24));
  check('B2: 初始只有一块宠物画布可见', base && base.visibleStages.length === 1
    && base.visibleStages[0] === 'pet-cat', JSON.stringify(base && base.visibleStages));

  // 普通 → 缅因 → 普通 → 缅因 → 其他普通
  await setPattern('mainecoon');
  const mc1 = await shape();
  check('B3: 切缅因猫：耳朵/尾巴/后爪/缩放/胸毛全部应用',
    mc1.earL !== base.earL && mc1.tail !== base.tail && mc1.tailW === '48'
    && mc1.footL !== base.footL && mc1.rootT !== base.rootT && mc1.chest === '1',
    JSON.stringify({ ear: mc1.earL.slice(0, 20), tailW: mc1.tailW, foot: mc1.footL, chest: mc1.chest }));

  await setPattern('solid');
  const back1 = await shape();
  check('B4: 缅因猫 → 普通猫：耳朵/尾巴/后爪/缩放/胸毛全部还原',
    eqShape(back1, base, SHAPE_KEYS), 'ear=' + back1.earL.slice(0, 20));

  await setPattern('mainecoon');
  await setPattern('tabby');
  const back2 = await shape();
  check('B5: 连续切换（缅因→虎斑）无残留', eqShape(back2, base, SHAPE_KEYS),
    JSON.stringify({ ear: back2.earL.slice(0, 18), tailW: back2.tailW }));

  // ★ 真实故障路径：缅因猫状态下重挂载猫咪，再切普通品种
  await setPattern('mainecoon');
  await js(`(async () => { await window.__mrrHost.mount(${JSON.stringify(CAT_MANIFEST)}); })()`);
  await new Promise((r) => setTimeout(r, 500));
  await setPattern('solid');
  const afterRemount = await shape();
  check('B6: 缅因猫状态重挂载后切普通猫，耳朵仍能正确还原（v0.3.2 的 bug）',
    eqShape(afterRemount, base, SHAPE_KEYS), 'ear=' + afterRemount.earL.slice(0, 24));

  // 反复来回，最终必须是普通猫形状
  for (let i = 0; i < 3; i++) { await setPattern('mainecoon'); await setPattern(i % 2 ? 'paws' : 'bicolor'); }
  const loopEnd = await shape();
  check('B7: 缅因↔普通连续 3 个来回，最终无残留（普通猫形状 = 基线）',
    eqShape(loopEnd, base, SHAPE_KEYS), JSON.stringify({ pattern: loopEnd.pattern, ear: loopEnd.earL.slice(0, 18) }));

  // ================= C. 宠物画布互斥 =================
  await js(`(async () => { await window.__mrrHost.mount(${JSON.stringify(CORGI_MANIFEST)}); })()`);
  await new Promise((r) => setTimeout(r, 500));
  const afterCorgi = await shape();
  check('C1: 切柯基后只有柯基画布可见（猫画布隐藏）',
    afterCorgi.visibleStages.length === 1 && afterCorgi.visibleStages[0] === 'pet-corgi',
    JSON.stringify(afterCorgi.visibleStages));
  await js(`(async () => { await window.__mrrHost.mount(${JSON.stringify(CAT_MANIFEST)}); })()`);
  await new Promise((r) => setTimeout(r, 500));
  const afterBackCat = await shape();
  check('C2: 切回猫咪后只有猫画布可见', afterBackCat.visibleStages.length === 1
    && afterBackCat.visibleStages[0] === 'pet-cat', JSON.stringify(afterBackCat.visibleStages));
  check('C3: 切回猫咪后外观仍为当前品种（无残留）', eqShape(afterBackCat, base, SHAPE_KEYS), 'ear=' + afterBackCat.earL.slice(0, 20));

  // 冷启动即是柯基（v0.3.2 会露出猫的静态标记）
  process.env.TEST_MANIFEST = JSON.stringify(CORGI_MANIFEST);
  const win2 = new BrowserWindow({
    x: -2200, y: 0, width: 380, height: 500, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  await win2.loadFile(path.join(ROOT, 'index.html'));
  await new Promise((r) => setTimeout(r, 1500));
  const cold = await win2.webContents.executeJavaScript(`(() => {
    const vis = Array.from(document.querySelectorAll('.pet-stage')).filter((el) => el.style.display !== 'none').map((el) => el.id);
    return { vis, adapter: window.__mrrHost.runtime.adapter && window.__mrrHost.runtime.adapter.id };
  })()`).catch(() => null);
  check('C4: 冷启动活动宠物是柯基时，猫的静态画布不残留', cold && cold.adapter === 'corgi'
    && cold.vis.length === 1 && cold.vis[0] === 'pet-corgi', JSON.stringify(cold));

  // ================= D. 设置页（卡片式布局 + 角色卡片） =================
  const swin = new BrowserWindow({
    x: -2200, y: 0, width: 860, height: 780, show: true, frame: false, skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'settings_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  await swin.loadFile(path.join(ROOT, 'settings.html'));
  await new Promise((r) => setTimeout(r, 900));
  const sjs = (code) => swin.webContents.executeJavaScript(code)
    .catch((e) => { console.log('SCRIPT-ERROR(settings):', String(e && e.message || e).slice(0, 300)); return null; });

  const shell = await sjs(`(() => {
    const nav = Array.from(document.querySelectorAll('.navitem')).map((n) => n.dataset.page);
    const pages = Array.from(document.querySelectorAll('.page')).map((p) => p.dataset.page);
    const onPages = Array.from(document.querySelectorAll('.page.on')).map((p) => p.dataset.page);
    const grid = document.getElementById('petGrid');
    return { nav, pages, onPages, gridInCard: !!(grid && grid.closest('.card')),
      navW: document.getElementById('nav').getBoundingClientRect().width,
      cardRadius: getComputedStyle(document.querySelector('.card')).borderRadius };
  })()`);
  check('D1: 设置页改成「左导航 + 右卡片」结构，宠物区在一个卡片里',
    shell && shell.nav.length === 7 && shell.pages.length === 7 && shell.onPages.length === 1
    && shell.onPages[0] === 'pet' && shell.gridInCard === true && shell.navW >= 150,
    JSON.stringify(shell));

  const pet0 = await sjs(`(() => {
    const cards = Array.from(document.querySelectorAll('#petGrid .petcard'));
    const chips = Array.from(document.querySelectorAll('#breedGrid .breed-chip'));
    return {
      n: cards.length,
      species: cards.map((c) => c.dataset.species),
      names: cards.map((c) => c.querySelector('.pname').textContent),
      on: cards.map((c) => c.dataset.species),
      picks: cards.map((c) => c.querySelector('.pick').textContent),
      imgs: cards.map((c) => c.querySelector('.thumb').style.backgroundImage || ''),
      states: cards.map((c) => c.querySelector('.pstate').textContent),
      breeds: chips.map((c) => c.dataset.name),
      breedIds: chips.map((c) => c.dataset.id),
      breedOn: chips.filter((c) => c.classList.contains('on')).map((c) => c.dataset.id),
      head: (document.querySelector('.page.on h1') || {}).textContent
    };
  })()`);
  // v0.6.0 Batch 1：物种卡从 2 张变 3 张（猫咪 / 狗狗 / 第三方）。
  // 第三方栏没有宠物时是空卡，不显示缩略图，只占位。
  check('D2: 猫咪/狗狗/第三方三张物种卡，猫的花色作为子选项列出五种',
    pet0 && pet0.n === 3 && pet0.head === '宠物'
    && pet0.species.join() === 'cat,dog,other' && pet0.names.join() === '猫咪,狗狗,第三方'
    && pet0.picks[0] === '当前使用' && pet0.picks[1] === '选择'
    && /assets\/pets\/cat\.png/.test(pet0.imgs[0]) && /assets\/pets\/corgi\.png/.test(pet0.imgs[1])
    && /猫咪/.test(pet0.states[0]) && /柯基/.test(pet0.states[1])
    && pet0.breeds.join() === '猫咪,无毛猫,豹猫,布偶猫,阿比西尼亚猫,缅因猫'
    && pet0.breedIds[0] === 'official.cat.default'
    && pet0.breedOn.length === 1 && pet0.breedOn[0] === 'official.cat.default',
    JSON.stringify(pet0));

  const switched = await sjs(`(() => {
    document.querySelector('#petGrid .petcard[data-species="dog"]').click();
    return { sent: window.__stub.switchedJson(),
      disabled: Array.from(document.querySelectorAll('#petGrid .petcard, #breedGrid .breed-chip')).map((c) => c.disabled) };
  })()`);
  // 3 张物种卡 + 当前物种的 6 张宠物卡（5 只猫 + 缅因猫）
  check('D3: 点狗狗卡 → 切到柯基（复用 switchPet），两处按钮都禁用',
    switched && JSON.parse(switched.sent)[0] === 'official.corgi.default'
    && switched.disabled.length === 9 && switched.disabled.every(Boolean), JSON.stringify(switched));

  const afterAck = await sjs(`(() => {
    window.__stub.pushActiveJson(JSON.stringify({ activeId: 'official.corgi.default',
      pets: [{ id: 'official.cat.default', name: '猫咪', breedName: '猫咪', species: 'cat' },
        { id: 'official.corgi.default', name: '狗狗 · 柯基', breedName: '柯基', species: 'dog' }] }));
    const cards = Array.from(document.querySelectorAll('#petGrid .petcard'));
    const chips = Array.from(document.querySelectorAll('#breedGrid .breed-chip'));
    return { on: cards.filter((c) => c.classList.contains('on')).map((c) => c.dataset.species),
      picks: cards.map((c) => c.querySelector('.pick').textContent),
      breeds: chips.map((c) => c.dataset.name),
      disabled: cards.concat(chips).map((c) => c.disabled) };
  })()`);
  check('D4: 切到狗狗后狗卡变「当前使用」，花色区只列柯基',
    afterAck && afterAck.on.length === 1 && afterAck.on[0] === 'dog'
    && afterAck.picks[0] === '选择' && afterAck.picks[1] === '当前使用'
    && afterAck.breeds.join() === '柯基'
    && afterAck.disabled.every((d) => d === false), JSON.stringify(afterAck));

  const failed = await sjs(`(() => {
    window.__stub.pushActiveJson(JSON.stringify({ activeId: 'official.cat.default', error: 'boom',
      failedId: 'official.corgi.default',
      pets: [{ id: 'official.cat.default', name: '猫咪', breedName: '猫咪', species: 'cat' },
        { id: 'official.corgi.default', name: '狗狗 · 柯基', breedName: '柯基', species: 'dog' }] }));
    const t = document.getElementById('toast');
    const cards = Array.from(document.querySelectorAll('#petGrid .petcard'));
    return { on: cards.filter((c) => c.classList.contains('on')).map((c) => c.dataset.species),
      toast: t.textContent, on2: t.classList.contains('on'), disabled: cards.map((c) => c.disabled) };
  })()`);
  check('D5: 切换失败显示明确提示，卡片回到真实物种（猫咪）',
    failed && failed.on[0] === 'cat' && failed.on2 === true
    && /柯基/.test(failed.toast) && /失败/.test(failed.toast)
    && failed.disabled.every((d) => d === false), JSON.stringify(failed));

  const breedPick = await sjs(`(() => {
    window.__stub.pushActiveJson(JSON.stringify({ activeId: 'official.cat.default',
      pets: [
        { id: 'official.cat.default', name: '猫咪', breedName: '猫咪', species: 'cat' },
        { id: 'official.corgi.default', name: '狗狗 · 柯基', breedName: '柯基', species: 'dog' },
        { id: 'official.sphynx.default', name: '猫咪 · 无毛猫', breedName: '无毛猫', species: 'cat' },
        { id: 'official.bengal.default', name: '猫咪 · 豹猫', breedName: '豹猫', species: 'cat' },
        { id: 'official.ragdoll.default', name: '猫咪 · 布偶猫', breedName: '布偶猫', species: 'cat' },
        { id: 'official.abyssinian.default', name: '猫咪 · 阿比西尼亚猫', breedName: '阿比西尼亚猫', species: 'cat' }
      ] }));
    document.querySelector('#breedGrid .breed-chip[data-id="official.bengal.default"]').click();
    return { sent: window.__stub.switchedJson(),
      card: document.querySelector('#petGrid .petcard.on').dataset.species };
  })()`);
  check('D6: 点猫花色（豹猫）走同一个切换通道，仍留在猫咪物种卡上',
    breedPick && JSON.parse(breedPick.sent).slice(-1)[0] === 'official.bengal.default'
    && breedPick.card === 'cat', JSON.stringify(breedPick));

  const navJump = await sjs(`(() => {
    document.querySelector('.navitem[data-page="look"]').click();
    const vis = Array.from(document.querySelectorAll('.page.on')).map((p) => p.dataset.page);
    const hasFur = !!document.querySelector('.page.on #fur');
    document.querySelector('.navitem[data-page="pet"]').click();
    return { vis, hasFur, back: Array.from(document.querySelectorAll('.page.on')).map((p) => p.dataset.page) };
  })()`);
  check('D7: 点左侧导航切分区（外观→毛色控件在可见页里），能切回宠物',
    navJump && navJump.vis.length === 1 && navJump.vis[0] === 'look' && navJump.hasFur === true
    && navJump.back[0] === 'pet', JSON.stringify(navJump));

  await swin.capturePage().then((img) => {
    fs.writeFileSync(path.join(ROOT, 'v033-settings.png'), img.toPNG());
  }).catch(() => {});

  const pass = results.filter((r) => r.ok).length;
  console.log(`\n通过 == ${pass}/${results.length}`);
  const fails = results.filter((r) => !r.ok);
  if (fails.length) console.log('失败项: ' + fails.map((f) => f.name).join(' | '));
  app.exit(fails.length ? 1 : 0);
});
