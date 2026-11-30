/* 品种切换外观探针（离屏调试用，非回归测试）
   用法: electron tools/breed_probe.js */
const { app, BrowserWindow } = require('electron');
const path = require('path');

app.disableHardwareAcceleration();

const readShape = `(() => {
  const d = (id, i) => document.querySelector('#' + id).children[i].getAttribute('d');
  return {
    pattern: window.__mrrHost.settings.pattern,
    earL: d('ear-L', 0).slice(0, 40),
    earLi: d('ear-L', 1).slice(0, 40),
    earR: d('ear-R', 0).slice(0, 40),
    tail: document.querySelector('#tail .tail-stroke').getAttribute('d').slice(0, 40),
    tailW: document.querySelector('#tail .tail-stroke').getAttribute('stroke-width'),
    footL: document.getElementById('pawB-L').getAttribute('cx') + ',' + document.getElementById('pawB-L').getAttribute('cy'),
    footR: document.getElementById('pawB-R').getAttribute('cx') + ',' + document.getElementById('pawB-R').getAttribute('cy'),
    rootT: document.getElementById('cat-root').getAttribute('transform'),
    chest: document.getElementById('mc-fur-body') && document.getElementById('mc-fur-body').getAttribute('opacity')
  };
})()`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    x: -2200, y: 0, width: 380, height: 500, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  win.webContents.on('console-message', (...args) => {
    const msg = args.find((a) => typeof a === 'string' && a.length > 0 && !/^file:|^http/.test(a));
    if (msg) console.log('[renderer]', String(msg).slice(0, 300));
  });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  await new Promise((r) => setTimeout(r, 1400));

  const js = (code) => win.webContents.executeJavaScript(code)
    .catch((e) => { console.log('SCRIPT-ERROR:', String(e && e.message || e).slice(0, 400)); return null; });

  const setPattern = (p) => js(`(() => {
    const h = window.__mrrHost;
    const prev = { ...h.settings };
    h.settings.pattern = ${JSON.stringify(p)};
    const a = h.runtime.adapter;
    if (a && a.onSettingsChanged) a.onSettingsChanged(prev);
    return true;
  })()`);

  const base = await js(readShape);
  console.log('BASE(solid)   ', JSON.stringify(base));

  for (const p of ['mainecoon', 'solid', 'mainecoon', 'tabby', 'mainecoon', 'paws']) {
    await setPattern(p);
    await new Promise((r) => setTimeout(r, 120));
    const s = await js(readShape);
    console.log(String(p).padEnd(14), JSON.stringify(s));
  }

  // ---- 复现关键场景：缅因猫状态下重新挂载猫（切柯基再切回 / 任何重挂载） ----
  await setPattern('mainecoon');
  await new Promise((r) => setTimeout(r, 150));
  await js(`(async () => {
    const h = window.__mrrHost;
    const m = { manifestVersion: 1, id: 'official.cat.default', name: { 'zh-CN': '猫咪' }, version: '1.0.0',
      author: 't', runtime: { adapter: 'cat', minVersion: '0.3.0' }, appearance: { type: 'svg' },
      animations: { idle: { type: 'native' } },
      capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction'] };
    await h.mount(m);
  })()`);
  await new Promise((r) => setTimeout(r, 600));
  const afterRemount = await js(readShape);
  console.log('\nREMOUNT(仍缅因) ', JSON.stringify(afterRemount));
  await setPattern('solid');
  await new Promise((r) => setTimeout(r, 200));
  const afterRemountSolid = await js(readShape);
  console.log('REMOUNT→solid  ', JSON.stringify(afterRemountSolid));
  console.log('!! 重挂载后耳朵能恢复吗:', afterRemountSolid.earL === base.earL);

  // 对比 base 与最终 paws 的耳朵是否一致
  const final = await js(readShape);
  console.log('\nEARS-MATCH-BASE:', final.earL === base.earL && final.earLi === base.earLi && final.earR === base.earR);
  console.log('TAIL-MATCH-BASE:', final.tail === base.tail && final.tailW === base.tailW);
  console.log('FEET-MATCH-BASE:', final.footL === base.footL && final.footR === base.footR);
  console.log('ROOT-MATCH-BASE:', final.rootT === base.rootT, '|', final.rootT, 'vs', base.rootT);
  console.log('CHEST:', final.chest, 'vs base', base.chest);

  app.exit(0);
});
