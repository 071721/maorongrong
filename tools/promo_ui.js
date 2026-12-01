'use strict';
/* 宣传片素材录制 B 组：OBS 透明源（R16）、设置页自定义（R18）、语言切换（R19）。
   与 promo_record.js 同一套采集方式（CDP Page.startScreencast，PNG 带 alpha，~25fps），
   帧目录与 _stamps.json 格式一致，供 promo_compose.py 统一重定时。
   用法：electron tools/promo_ui.js [--only=R16,R18] */
process.stdout.on('error', () => {});

const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const { ObsSource } = require('../src/main/obs-source');

if (process.env.ELECTRON_RUN_AS_NODE) delete process.env.ELECTRON_RUN_AS_NODE;

const ROOT = path.join(__dirname, '..');
const OUT = path.join(app.getPath('temp'), 'mr-promo', 'frames');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ONLY = (() => {
  const a = process.argv.find((x) => x.startsWith('--only='));
  return a ? a.slice(7).split(',').map((s) => s.trim()).filter(Boolean) : null;
})();

function makeWin(opts, preload) {
  return new BrowserWindow(Object.assign({
    show: true, frame: false, skipTaskbar: true, hasShadow: false, backgroundColor: '#00000000',
    webPreferences: {
      preload: preload ? path.join(__dirname, preload) : undefined,
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  }, opts));
}

// 对某个窗口开 screencast，返回 { dir, stats, stop }
async function startCast(win, id, sampleMs) {
  const dir = path.join(OUT, id);
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 120 });
  fs.mkdirSync(dir, { recursive: true });
  const dbg = win.webContents.debugger;
  if (!dbg.isAttached()) dbg.attach('1.3');
  const stamps = [];
  let idx = 0, lastAt = 0, running = true;
  dbg.on('message', (e, method, params) => {
    if (method !== 'Page.screencastFrame') return;
    if (running) {
      const now = Date.now();
      if (now - lastAt >= (sampleMs || 32)) {
        lastAt = now;
        fs.writeFileSync(path.join(dir, 'f' + String(idx).padStart(4, '0') + '.png'),
          Buffer.from(params.data, 'base64'));
        stamps.push(now);
        idx += 1;
      }
    }
    dbg.sendCommand('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {});
  });
  await dbg.sendCommand('Page.startScreencast', { format: 'png', quality: 100, everyNthFrame: 1 });
  const stop = async () => {
    running = false;
    await wait(120);
    try { await dbg.sendCommand('Page.stopScreencast'); } catch (_) {}
    try { dbg.detach(); } catch (_) {}
    const size = await win.webContents.executeJavaScript('({w: innerWidth, h: innerHeight})').catch(() => ({ w: 0, h: 0 }));
    fs.writeFileSync(path.join(dir, '_stamps.json'), JSON.stringify({
      id, w: size.w * 2, h: size.h * 2, frames: idx, size: { w: size.w * 2, h: size.h * 2 }, stamps
    }));
    return idx;
  };
  return { stop, dir, get count() { return idx; } };
}

const js = (win) => (code) => win.webContents.executeJavaScript(code).catch((e) => {
  console.log('  SCRIPT-ERROR', String(e && e.message || e).slice(0, 160)); return null;
});

/* CDP screencast 只在画面有变化时推帧；设置页这类几乎静止的界面会掉到 2~3fps。
   在角落里放一个肉眼看不出的 1px 点做 20ms 抖动，让每帧都有新像素，采集就稳定到 ~25fps。 */
const beat = (win) => js(win)(`(() => {
  if (window.__beat) return 1;
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;background:#fff;opacity:.02;pointer-events:none;z-index:2147483647';
  document.body.appendChild(d);
  window.__beat = setInterval(() => { d.style.opacity = d.style.opacity === '0.02' ? '0.03' : '0.02'; }, 20);
  return 1;
})()`);

// ---------------- R16：OBS 浏览器源 ----------------
async function clipObs() {
  const petWin = makeWin({ x: -3200, y: 0, width: 480, height: 632, transparent: true }, 'promo_stub.js');
  // v0.6 重录：whiteEdge 默认 true 会在透明源四周留一圈白边，
  // 削弱「不用抠像、本来就是透明」的说服力 → 拍 R16 时显式关掉。
  process.env.TEST_PROPS = JSON.stringify({
    adapter: 'cat',
    settings: { sleepMin: 0, keyboardLayout: 'compact', whiteEdge: false }
  });
  await petWin.loadFile(path.join(ROOT, 'index.html'));
  await wait(1200);

  // 宠物窗开 screencast 只为拿「最新一帧」喂给 ObsSource，不落盘
  const pdbg = petWin.webContents.debugger;
  pdbg.attach('1.3');
  let latest = null;
  pdbg.on('message', (e, method, params) => {
    if (method !== 'Page.screencastFrame') return;
    latest = Buffer.from(params.data, 'base64');
    pdbg.sendCommand('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {});
  });
  await pdbg.sendCommand('Page.startScreencast', { format: 'png', quality: 100, everyNthFrame: 1 });

  const obs = new ObsSource({ port: 27421, capture: async () => latest, log: (m) => console.log('  ' + m) });
  const ok = obs.start();
  console.log('  obs source', ok ? 'listening' : 'FAILED', obs.url);
  await wait(600);

  const obsWin = makeWin({ x: -3200, y: -1200, width: 960, height: 540, transparent: false, backgroundColor: '#17181b' });
  await obsWin.loadURL(obs.url);
  // 模拟 OBS 场景底色 + 源标签（真实像素仍来自 /frame.png 轮询）
  await js(obsWin)(`(() => {
    document.body.style.background = '#17181b';
    const tag = document.createElement('div');
    tag.textContent = 'OBS · 浏览器源 127.0.0.1:27421';
    tag.style.cssText = 'position:fixed;left:18px;top:14px;font:13px/1.4 system-ui;color:#8b8f98;letter-spacing:.5px';
    document.body.appendChild(tag);
    return 1;
  })()`);
  await wait(1200);

  const cast = await startCast(obsWin, 'R16_OBS浏览器源');
  // 让宠物敲字，证明 OBS 拿到的是活的透明画面
  const petJs = js(petWin);
  const letters = 'abcdefghijklmnop';
  await petJs("window.__test.emitEvent(JSON.stringify({type:'keyboard.activity',payload:{name:'a',state:'down',hand:'left',keyCategory:'letter'}}))");
  await wait(80);
  await petJs("window.__test.emitEvent(JSON.stringify({type:'keyboard.activity',payload:{name:'a',state:'up',hand:'left',keyCategory:'letter'}}))");
  await wait(400);
  await petJs("window.__catPose && window.__catPose.confirm()");
  await wait(3000);
  for (let i = 0; i < 10; i++) {
    const ch = letters[i % letters.length];
    await petJs("window.__test.emitEvent(JSON.stringify({type:'keyboard.activity',payload:{name:'" + ch
      + "',state:'down',hand:'right',keyCategory:'letter'}}))");
    await wait(70);
    await petJs("window.__test.emitEvent(JSON.stringify({type:'keyboard.activity',payload:{name:'" + ch
      + "',state:'up',hand:'right',keyCategory:'letter'}}))");
    await wait(130);
  }
  await wait(600);
  const frames = await cast.stop();
  console.log('REC R16_OBS浏览器源  frames=' + frames);

  obs.stop();
  try { pdbg.sendCommand('Page.stopScreencast'); pdbg.detach(); } catch (_) {}
  obsWin.destroy(); petWin.destroy();
}

// ---------------- 设置页：R18 / R19 ----------------
async function clipSettings(which) {
  const win = makeWin({
    x: -2400, y: 0, width: 860, height: 780, transparent: false, backgroundColor: '#f4f1ea'
  }, 'docs_stub.js');
  await win.loadFile(path.join(ROOT, 'settings.html'), { search: '?lang=zh-CN' });
  await wait(800);
  // 离屏窗口可能按 2 倍分配，按实测视口反推缩放，保证 860 CSS 宽
  for (let i = 0; i < 4; i++) {
    const iw = await js(win)('innerWidth');
    if (!iw || Math.abs(iw - 860) <= 1) break;
    win.webContents.setZoomFactor(win.webContents.getZoomFactor() * iw / 860);
    await wait(300);
  }
  await js(win)(`document.querySelector('.navitem[data-page="look"]').click(); 1`);
  await wait(700);
  await beat(win);
  await wait(400);

  if (which === 'R19') {
    const cast = await startCast(win, 'R19_语言切换');
    const pick = async (v) => {
      await js(win)(`(() => { const s = document.getElementById('lang'); s.value = '${v}';
        s.dispatchEvent(new Event('change', {bubbles:true})); return s.value; })()`);
      await wait(1300);
    };
    await wait(600);
    await pick('en');
    await pick('ja');
    await pick('zh-CN');
    await wait(600);
    console.log('REC R19_语言切换  frames=' + await cast.stop());
    win.destroy();
    return;
  }

  // R18：底色三花 → 叠白爪 + 虎斑 + 白胸 → 折耳 → 保存花色
  await js(win)(`document.getElementById('patternRow').scrollIntoView({block:'center'}); 1`);
  await wait(500);
  const cast = await startCast(win, 'R18_设置页自定义');
  await wait(500);
  const tap = (sel) => js(win)(`(() => { const el = document.querySelector('${sel}');
    if (!el) return 'miss'; el.click(); return 'ok'; })()`);
  await tap('#bgGrid .pat-card[data-bg="calico"]');
  await wait(900);
  await tap('#markGrid .pat-card[data-mark="paws"]');
  await wait(700);
  await tap('#markGrid .pat-card[data-mark="tabby"]');
  await wait(700);
  await tap('#markGrid .pat-card[data-mark="chest"]');
  await wait(900);
  await js(win)(`document.getElementById('earFoldRow').scrollIntoView({block:'center'}); 1`);
  await wait(600);
  await js(win)(`(() => { const s = document.getElementById('earFold'); s.value = 'both';
    s.dispatchEvent(new Event('change', {bubbles:true})); return s.value; })()`);
  await wait(900);
  await js(win)(`document.getElementById('furSave').scrollIntoView({block:'center'}); 1`);
  await wait(500);
  await js(win)(`(() => { const n = document.getElementById('furSaveName'); if (n) { n.value = '咪咪'; n.dispatchEvent(new Event('input',{bubbles:true})); }
    document.getElementById('furSave').click(); return 1; })()`);
  await wait(1400);
  console.log('REC R18_设置页自定义  frames=' + await cast.stop());
  win.destroy();
}

// ---------------- R20：设置页缩放滑杆（第 12 镜后半） ----------------
// 第 12 镜原写「托盘调大小/透明度/白边」，产品无此菜单项；真实路径是设置页 #catSize。
// 只拍一根滑杆：拖到 62% 再拖到 145%，右下角数值跟着跳，用来吃掉「要调大小」这半句。
async function clipScale() {
  const win = makeWin({
    x: -2400, y: 0, width: 860, height: 780, transparent: false, backgroundColor: '#f4f1ea'
  }, 'docs_stub.js');
  await win.loadFile(path.join(ROOT, 'settings.html'), { search: '?lang=zh-CN' });
  await wait(800);
  for (let i = 0; i < 4; i++) {
    const iw = await js(win)('innerWidth');
    if (!iw || Math.abs(iw - 860) <= 1) break;
    win.webContents.setZoomFactor(win.webContents.getZoomFactor() * iw / 860);
    await wait(300);
  }
  await js(win)(`document.getElementById('catSize').scrollIntoView({block:'center'}); 1`);
  await wait(700);
  await beat(win);
  await wait(400);

  const cast = await startCast(win, 'R20_设置页缩放滑杆');
  const setVal = (v) => js(win)(`(() => { const s = document.getElementById('catSize');
    s.value = '${v}';
    s.dispatchEvent(new Event('input', {bubbles:true}));
    return s.value; })()`);

  await wait(600);
  for (let v = 100; v >= 62; v -= 2) { await setVal(v); await wait(45); }   // 往小了拖
  await wait(600);
  for (let v = 62; v <= 128; v += 2) { await setVal(v); await wait(45); }   // 往回拖
  await wait(400);
  for (let v = 128; v <= 145; v += 1) { await setVal(v); await wait(55); }  // 推到 145 顶格
  await wait(1000);
  console.log('REC R20_设置页缩放滑杆  frames=' + await cast.stop());
  win.destroy();
}

app.whenReady().then(async () => {
  const plan = ONLY || ['R16', 'R18', 'R19'];
  try {
    for (const one of plan) {
      if (one === 'R16') await clipObs();
      else if (one === 'R18') await clipSettings('R18');
      else if (one === 'R19') await clipSettings('R19');
      else if (one === 'R20') await clipScale();
    }
  } catch (e) {
    console.log('FAIL', String(e && e.stack || e));
  }
  app.quit();
});
