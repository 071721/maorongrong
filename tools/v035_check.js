// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.3.5 回归（离屏）：十只新狗狗 + 设置页物种化
   1) 十个包 manifest 过校验、KNOWN_ADAPTERS 登记、缩略图存在
   2) 画布节点契约齐全（feline-adapter 按前缀取节点）
   3) 渲染：挂载后只有自己的画布可见、键盘建好、打字爪子落键、睡闭眼 Zzz
   4) 设置页：两张物种卡、狗卡下列出 11 种花色、外观毛色下拉跟着物种变
   用法: electron tools/v035_check.js */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const { loadManifestFile, KNOWN_ADAPTERS } = require(path.join(ROOT, 'src', 'shared', 'pet-schema'));

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 240) : ''}`);
};

const DOGS = [
  { id: 'shiba', name: '柴犬' },
  { id: 'husky', name: '哈士奇' },
  { id: 'golden', name: '金毛' },
  { id: 'samoyed', name: '萨摩耶' },
  { id: 'bordercollie', name: '边牧' },
  { id: 'australian', name: '澳牧' },
  { id: 'germanshepherd', name: '德牧' },
  { id: 'rural', name: '田园犬' },
  { id: 'poodle', name: '贵宾' },
  { id: 'bichon', name: '比熊' }
];

const NODE_IDS = (p) => [
  'rig', 'bodyg', 'body', 'tailg', 'tail', 'head', 'earL', 'earR',
  'eyeL', 'eyeR', 'pupilL', 'pupilR', 'glintL', 'glintR',
  'armL', 'armL-body', 'armL-edge', 'pawL-g', 'pawL',
  'armR', 'armR-body', 'armR-edge', 'pawR-g', 'pawR', 'zzz',
  'keyboard', 'mouse'
];

const mk = (id, adapter, name, species) => JSON.stringify({
  manifestVersion: 1, id, name: { 'zh-CN': name }, version: '1.0.0', author: 't', species,
  runtime: { adapter, minVersion: '0.3.0' }, appearance: { type: 'svg' },
  animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
});

const DESCRIBE = (p) => `(() => {
  const g = (s) => document.getElementById(${JSON.stringify(p)} + '-' + s);
  const stages = Array.from(document.querySelectorAll('.pet-stage'));
  return {
    vis: stages.filter((el) => el.style.display !== 'none').map((el) => el.id),
    keys: document.querySelectorAll('#${p}-keyboard .key').length,
    pawR: (g('pawR-g') || {}).getAttribute ? g('pawR-g').getAttribute('transform') : null,
    eyeL: (g('eyeL') || {}).getAttribute ? g('eyeL').getAttribute('transform') : null,
    zzz: (g('zzz') || {}).getAttribute ? g('zzz').getAttribute('opacity') : null,
    adapter: window.__mrrHost && window.__mrrHost.runtime.adapter && window.__mrrHost.runtime.adapter.id
  };
})()`;

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  // ===== A. 静态：包 / 适配器 / 缩略图 =====
  for (const d of DOGS) {
    const res = loadManifestFile(path.join(ROOT, 'pets', 'official', d.id, 'manifest.json'));
    check(`A-${d.id}: manifest 通过校验，物种=dog、adapter=${d.id}`,
      res.ok && res.manifest.species === 'dog' && res.manifest.runtime.adapter === d.id,
      res.ok ? JSON.stringify(res.manifest.name) : JSON.stringify(res.errors));
    check(`A-${d.id}: 适配器已登记在 KNOWN_ADAPTERS`, KNOWN_ADAPTERS.includes(d.id));
    check(`A-${d.id}: 缩略图存在`, fs.existsSync(path.join(ROOT, 'assets', 'pets', d.id + '.png')));
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const missing = NODE_IDS(d.id).filter((s) => !html.includes(`id="${d.id}-${s}"`));
    check(`A-${d.id}: 画布 27 节点契约齐全`, missing.length === 0, missing.join(','));
  }
  {
    const ids = ['cat', 'sphynx', 'bengal', 'ragdoll', 'abyssinian',
      'corgi', ...DOGS.map((d) => d.id)];
    const ok = ids.every((seg) => {
      const r = loadManifestFile(path.join(ROOT, 'pets', 'official', seg, 'manifest.json'));
      const isDog = seg === 'corgi' || DOGS.some((d) => d.id === seg);
      return r.ok && r.manifest.species === (isDog ? 'dog' : 'cat');
    });
    check('A-16: 所有包的物种归属正确（5 猫 + 11 狗）', ok && ids.length === 16);

    const pm = fs.readFileSync(path.join(ROOT, 'src', 'main', 'pet-package-manager.js'), 'utf8');
    check('A-17: PET_ORDER 把默认猫排第一', pm.indexOf("'official.cat.default'") < pm.indexOf("'official.sphynx.default'")
      && pm.indexOf("'official.corgi.default'") < pm.indexOf("'official.shiba.default'"));
  }

  // ===== B. 渲染（逐只挂载） =====
  const win = new BrowserWindow({
    x: -2400, y: 0, width: 380, height: 500, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  win.webContents.on('console-message', (...args) => {
    const msg = args.find((a) => typeof a === 'string' && a.length > 0 && !/^file:|^http|Security Warning/.test(a));
    if (msg && /error|失败|Cannot|undefined/.test(msg)) console.log('[renderer]', String(msg).slice(0, 200));
  });
  await win.loadFile(path.join(ROOT, 'index.html'));
  await new Promise((r) => setTimeout(r, 1300));
  const js = (code) => win.webContents.executeJavaScript(code).catch((e) => {
    console.log('SCRIPT-ERROR:', String((e && e.message) || e).slice(0, 300)); return null;
  });
  const key = (name, state) => js(`window.__test.emitEvent(JSON.stringify({
    type: 'keyboard.activity', timestamp: Date.now(), source: 'platform',
    payload: { name: ${JSON.stringify(name)}, state: '${state}', hand: 'left', keyCategory: 'letter' } }))`);

  for (const d of DOGS) {
    await js(`(async () => { await window.__mrrHost.mount(${mk('official.' + d.id + '.default', d.id, d.name, 'dog')}); })()`);
    await new Promise((r) => setTimeout(r, 650));
    let v = await js(DESCRIBE(d.id));
    check(`B-${d.id}: 挂载后只有自己的画布可见，适配器正确`,
      v && v.vis.length === 1 && v.vis[0] === 'pet-' + d.id && v.adapter === d.id,
      v && JSON.stringify({ vis: v.vis, adapter: v.adapter }));
    check(`B-${d.id}: 键盘道具建好（≥30 键）`, v && v.keys >= 30, v && v.keys);

    await key('a', 'down'); await key('s', 'down');
    await new Promise((r) => setTimeout(r, 300));
    v = await js(DESCRIBE(d.id));
    check(`B-${d.id}: 打字时右爪离开静止位`, v && v.pawR && v.pawR !== 'translate(0.0 0.0)', v && v.pawR);
    await key('a', 'up'); await key('s', 'up');
    await new Promise((r) => setTimeout(r, 420));

    await js(`window['__${d.id}Pose'] && window['__${d.id}Pose'].sleep()`);
    await new Promise((r) => setTimeout(r, 700));
    v = await js(DESCRIBE(d.id));
    const sy = v && v.eyeL && /scale\(1 (0\.[0-2]\d*)\)/.exec(v.eyeL);
    check(`B-${d.id}: 睡着闭眼 + Zzz 浮出`, !!sy && Number(v.zzz) > 0.5,
      v && JSON.stringify({ eyeL: v.eyeL, zzz: v.zzz }));
    await js(`window['__${d.id}Pose'] && window['__${d.id}Pose'].wake()`);
  }

  // ===== C. 设置页物种化 =====
  {
    const settings = fs.readFileSync(path.join(ROOT, 'settings.js'), 'utf8');
    const html = fs.readFileSync(path.join(ROOT, 'settings.html'), 'utf8');
    check('C1: 物种卡只有猫/狗两张',
      /const SPECIES = \[\s*\{\s*key: 'cat'[\s\S]*?\{\s*key: 'dog'/.test(settings));
    check('C2: 缩略图映射覆盖 10 只新狗',
      DOGS.every((d) => settings.includes(d.id + ": 'assets/pets/" + d.id + ".png'")));
    check('C3: 毛色下拉按物种重建（含 optgroup）',
      settings.includes('function renderFurOptions()') && settings.includes("o.value = 'b:' + p.id")
      && settings.includes("activeSpecies === 'cat'") && settings.includes('renderFurOptions();\n    const grid'));
    check('C4: 外观页选品种走切换宠物通道',
      settings.includes("v.indexOf('b:') === 0") && settings.includes('pickPet(v.slice(2))'));
    check('C5: 花色卡片是 grid 布局（可预览卡）',
      html.includes('.breed-grid { display: grid') && html.includes('background-size: auto 70px'));
    check('C6: 狗狗包 Manifest 全为 dog', DOGS.every((d) => {
      const r = loadManifestFile(path.join(ROOT, 'pets', 'official', d.id, 'manifest.json'));
      return r.ok && r.manifest.species === 'dog';
    }));
  }

  // 切回猫确认无残留
  await js(`(async () => { await window.__mrrHost.mount(${mk('official.cat.default', 'cat', '猫咪', 'cat')}); })()`);
  await new Promise((r) => setTimeout(r, 650));
  const back = await js(`(() => {
    const stages = Array.from(document.querySelectorAll('.pet-stage'));
    return { vis: stages.filter((el) => el.style.display !== 'none').map((el) => el.id),
      poses: ${JSON.stringify(DOGS.map((d) => `!!window['__${d.id}Pose']`))}.map(eval) };
  })()`);
  check('C7: 切回猫后 10 只狗的验证钩子都清掉且只剩猫画布',
    back && back.vis.length === 1 && back.vis[0] === 'pet-cat'
    && back.poses.every((x) => x === false), back && JSON.stringify(back));

  const pass = results.filter((r) => r.ok).length;
  console.log(`\n== v0.3.5 回归: ${pass}/${results.length} 通过 ==`);
  app.exit(pass === results.length ? 0 : 1);
}).catch((e) => { console.error(e); app.exit(1); });
