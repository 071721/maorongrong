// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.3.1 修复回归（离屏）：P0-1 / P0-2 / P1-1 / P1-2 + 反复切换。
   用法: electron tools/v031_check.js
   原 tools/v031_check.js（v03_check.js）保持原样，本文件只测新增修复项。 */
const { app, BrowserWindow } = require('electron');
const path = require('path');

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 200) : ''}`);
};

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  // ============ 主进程侧单元测试（不需要窗口） ============
  // P0-1：InputManager 窗口引用同步
  {
    const { InputManager } = require('../src/main/input-manager');
    const im = new InputManager({ eventBus: { emit() {} }, win: null, settingsWin: null, getSettings: () => ({}) });
    check('P0-1 input: 无设置窗口时不误判焦点', im.settingsFocused() === false);
    const fakeFocused = { isDestroyed: () => false, isFocused: () => true };
    im.setWindows({ settingsWin: fakeFocused });
    check('P0-1 input: 设置窗口创建后同步引用 → 有焦点', im.settingsFocused() === true);
    im.setWindows({ settingsWin: null });
    check('P0-1 input: 设置窗口关闭后清空引用', im.settingsFocused() === false && im.settingsWin === null);
    im.setWindows({ win: 'fake-pet-win', settingsWin: fakeFocused });
    check('P0-1 input: 部分更新不覆盖其它引用', im.win === 'fake-pet-win' && im.settingsWin === fakeFocused);
  }
  // P1-1：PetPackageManager 延迟持久化 + 回滚
  {
    const os = require('os');
    const { PetPackageManager } = require('../src/main/pet-package-manager');
    const pm = new PetPackageManager(path.join(os.tmpdir(), 'mrr-v031-test-' + Date.now()));
    pm.installed = { schemaVersion: 1, activePetId: null, installed: [] };
    pm.pets.set('official.cat.default', { manifest: { id: 'official.cat.default', version: '1.0.0' }, dir: 'x' });
    pm.pets.set('official.corgi.default', { manifest: { id: 'official.corgi.default', version: '1.0.0' }, dir: 'y' });
    pm.activeId = 'official.cat.default';
    pm.installed.activePetId = 'official.cat.default';
    const fs = require('fs');
    const gone = !fs.existsSync(pm.installedFile);
    const a = pm.setActive('official.corgi.default', { persist: false });
    const notSaved = !fs.existsSync(pm.installedFile);
    check('P1-1 pm: setActive(persist:false) 只改内存不写盘', a && a.manifest.id === 'official.corgi.default'
      && pm.activeId === 'official.corgi.default' && notSaved && gone);
    const back = pm.revertActive('official.cat.default');
    check('P1-1 pm: revertActive 回滚并写盘', back && back.manifest.id === 'official.cat.default'
      && fs.existsSync(pm.installedFile)
      && JSON.parse(fs.readFileSync(pm.installedFile, 'utf8')).activePetId === 'official.cat.default');
    const fb = pm.fallbackFrom('official.cat.default');
    check('P1-1 pm: fallbackFrom 找到备胎', fb && fb.manifest.id === 'official.corgi.default');
    pm.revertActive('official.cat.default');
  }

  // ============ 渲染端离屏测试 ============
  const win = new BrowserWindow({
    x: -2200, y: 0, width: 380, height: 500, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  win.webContents.on('console-message', (...args) => {
    const msg = args.find((a) => typeof a === 'string' && a.length > 0 && !/^file:|^http/.test(a));
    if (msg) console.log('[renderer]', msg);
  });
  await new Promise((r) => setTimeout(r, 1400));

  const evalJs = (code) => win.webContents.executeJavaScript(code)
    .catch((e) => { console.log('SCRIPT-ERROR:', String(e && e.message || e).slice(0, 300)); return null; });
  const emitKey = (name, state) => evalJs(
    `window.__test.emitEvent(JSON.stringify({type:'keyboard.activity',timestamp:Date.now(),source:'platform',payload:{name:${JSON.stringify(name)},state:'${state}',hand:'left',keyCategory:'letter'}}))`
  );

  const CAT_MANIFEST = () => ({ manifestVersion: 1, id: 'official.cat.default', name: { 'zh-CN': '毛茸茸' },
    version: '1.0.0', author: 't', runtime: { adapter: 'cat', minVersion: '0.3.0' },
    appearance: { type: 'svg' }, animations: { idle: { type: 'native' } },
    capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction'] });

  // ---- 基线：官方猫已挂载 ----
  const s0 = await evalJs(`(() => { const h = window.__mrrHost;
    return { state: h.runtime.state, adapter: h.runtime.adapter && h.runtime.adapter.id,
      err: document.getElementById('err').textContent }; })()`);
  check('baseline: 官方猫运行中且无报错', s0.state === 'running' && s0.adapter === 'cat' && !s0.err, JSON.stringify(s0));

  // ---- P1-2：暂停期间不分发普通事件，resume 后恢复 ----
  await evalJs(`window.__mrrHost.runtime.pause()`);
  await emitKey('a', 'down');
  await new Promise((r) => setTimeout(r, 500));
  const p1 = await evalJs(`(() => { const h = window.__mrrHost;
    return { state: h.runtime.state, keyDown: !!document.querySelector('.key.down'),
      typed: document.getElementById('typed').textContent }; })()`);
  check('P1-2: paused 期间键盘事件不分发', p1.state === 'paused' && !p1.keyDown, JSON.stringify(p1));
  await evalJs(`window.__mrrHost.runtime.start()`);
  await emitKey('a', 'down');
  await new Promise((r) => setTimeout(r, 500));
  const p2 = await evalJs(`(() => { const h = window.__mrrHost;
    return { state: h.runtime.state, keyDown: !!document.querySelector('.key.down') }; })()`);
  check('P1-2: resume 后键盘互动恢复', p2.state === 'running' && p2.keyDown, JSON.stringify(p2));
  await emitKey('a', 'up');

  // ---- P1-1：装载失败自动回滚（坏适配器，容器不存在模拟空白窗口风险） ----
  const sBefore = await evalJs(`(() => { const h = window.__mrrHost;
    return { manifestId: h.manifest && h.manifest.id, adapter: h.runtime.adapter && h.runtime.adapter.id }; })()`);
  const r1 = await evalJs(`(async () => {
    window.MRRAdapters.broken = class {
      static id = 'broken'; static containerId = 'pet-nonexist';
      async initialize() { throw new Error('boom'); }
    };
    const bad = JSON.parse(JSON.stringify(window.__mrrHost.manifest));
    bad.id = 'official.broken.test'; bad.runtime.adapter = 'broken';
    const rolled = await window.__mrrHost.mount(bad);
    const h = window.__mrrHost;
    return { rolled, state: h.runtime.state, adapter: h.runtime.adapter && h.runtime.adapter.id,
      manifestId: h.manifest && h.manifest.id,
      catVisible: document.getElementById('pet-cat').style.display !== 'none',
      err: document.getElementById('err').textContent };
  })()`);
  check('P1-1: 装载失败自动回滚到上一只宠物', r1 && r1.state === 'running' && r1.adapter === 'cat'
    && r1.manifestId === sBefore.manifestId && r1.catVisible
    && /装载失败/.test(r1.err || ''), JSON.stringify(r1));

  // ---- P0-2：非官方宠物拿不到具体按键名 ----
  await evalJs(`(async () => {
    const m = JSON.parse(JSON.stringify(window.__mrrHost.manifest));
    m.id = 'thirdparty.test';                       // 非 official. 前缀
    await window.__mrrHost.mount(m);
  })()`);
  await new Promise((r) => setTimeout(r, 1200));
  await emitKey('a', 'down');
  await new Promise((r) => setTimeout(r, 500));
  const k1 = await evalJs(`(() => {
    const h = window.__mrrHost;
    return { id: h.manifest && h.manifest.id, official: h.allowsKeyDetail,
      keyDown: !!document.querySelector('.key.down') }; })()`);
  check('P0-2: 非官方宠物收不到具体按键（键帽不高亮）',
    k1.official === false && !k1.keyDown, JSON.stringify(k1));
  await emitKey('a', 'up');

  // ---- P0-2：能力门控——只申请 mouse.position 的宠物收不到键盘事件 ----
  await evalJs(`(async () => {
    const m = JSON.parse(JSON.stringify(window.__mrrHost.manifest));
    m.id = 'thirdparty.mouseonly'; m.capabilities = ['mouse.position'];
    await window.__mrrHost.mount(m);
  })()`);
  await new Promise((r) => setTimeout(r, 1200));
  await emitKey('b', 'down');
  await new Promise((r) => setTimeout(r, 500));
  const k2 = await evalJs(`(() => ({ keyDown: !!document.querySelector('.key.down'),
    caps: window.__mrrHost.manifest.capabilities }))()`);
  check('P0-2: 未申请 keyboard.activity 的宠物收不到键盘事件', !k2.keyDown, JSON.stringify(k2));
  await emitKey('b', 'up');

  // ---- 边界恢复：官方猫重新挂载后键帽高亮照常 ----
  await evalJs(`(async () => { await window.__mrrHost.mount(JSON.parse(${JSON.stringify(JSON.stringify(CAT_MANIFEST()))})); })()`);
  await new Promise((r) => setTimeout(r, 1200));
  await emitKey('a', 'down');
  await new Promise((r) => setTimeout(r, 500));
  const k3 = await evalJs(`(() => ({ official: window.__mrrHost.allowsKeyDetail,
    keyDown: !!document.querySelector('.key.down'),
    code: (document.querySelector('.key.down') || {}).dataset ? document.querySelector('.key.down').dataset.code : null }))()`);
  check('P0-2: 官方宠物键帽高亮/弹出按键不受影响', k3.official === true && k3.keyDown && k3.code === 'KeyA', JSON.stringify(k3));
  await emitKey('a', 'up');

  // ---- 反复切换：猫 ↔ 柯基 3 个来回 ----
  const CORGI_MANIFEST = () => ({ manifestVersion: 1, id: 'official.corgi.default', name: { 'zh-CN': '柯基' },
    version: '1.0.0', author: 't', runtime: { adapter: 'corgi', minVersion: '0.3.0' },
    appearance: { type: 'svg' }, animations: { idle: { type: 'native' } },
    capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction'] });
  let switchOk = true, switchDetail = '';
  for (let i = 0; i < 3; i++) {
    const expectCorgi = i % 2 === 0;
    const m1 = await evalJs(`(async () => {
      const m = ${JSON.stringify(JSON.stringify((expectCorgi ? CORGI_MANIFEST : CAT_MANIFEST)()))};
      const ok = await window.__mrrHost.mount(JSON.parse(m));
      const h = window.__mrrHost;
      return { ok, adapter: h.runtime.adapter && h.runtime.adapter.id,
        catHidden: document.getElementById('pet-cat').style.display === 'none',
        corgiHidden: document.getElementById('pet-corgi').style.display === 'none',
        residue: ${expectCorgi ? '!!window.__catPose' : '!!window.__corgiPose'} };
    })()`);
    const pass = m1 && m1.ok && m1.adapter === (expectCorgi ? 'corgi' : 'cat')
      && (expectCorgi ? (m1.catHidden && !m1.corgiHidden) : (!m1.catHidden && m1.corgiHidden))
      && !m1.residue;
    if (!pass) { switchOk = false; switchDetail = `round${i}: ` + JSON.stringify(m1); }
    await new Promise((r) => setTimeout(r, 400));
  }
  check('切换: 猫↔柯基 3 个来回无残留', switchOk, switchDetail);

  const fails = results.filter((r) => !r.ok).length;
  console.log(`\n== v0.3.1 修复回归: ${results.length - fails}/${results.length} 通过 ==`);
  win.destroy();
  app.exit(fails ? 1 : 0);
});
