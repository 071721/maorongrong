/* 柯基外观预览（离屏）：抓 idle / typing / happy / sleep 四张图
   用法: TEST_MANIFEST=<corgi manifest> electron tools/corgi_preview.js [后缀]
   输出: corgi-<后缀>-<状态>.png（透明底，附一张浅底合成图） */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.disableHardwareAcceleration();
const suffix = process.argv[2] || 'now';
const mode = process.argv[3] === 'cat' ? 'cat' : 'corgi';

const CORGI_MANIFEST = JSON.stringify({
  manifestVersion: 1,
  id: 'official.corgi.default',
  name: { 'zh-CN': '柯基' },
  version: '1.0.0',
  author: 't',
  runtime: { adapter: 'corgi', minVersion: '0.3.0' },
  appearance: { type: 'svg' },
  animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
});
const CAT_MANIFEST = JSON.stringify({
  manifestVersion: 1,
  id: 'official.cat.default',
  name: { 'zh-CN': '猫咪' },
  version: '1.0.0',
  author: 't',
  runtime: { adapter: 'cat', minVersion: '0.3.0' },
  appearance: { type: 'svg' },
  animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
});
process.env.TEST_MANIFEST = mode === 'cat' ? CAT_MANIFEST : CORGI_MANIFEST;
const pose = () => (mode === 'cat' ? 'window.__catPose' : 'window.__corgiPose');

app.whenReady().then(async () => {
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
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  await new Promise((r) => setTimeout(r, 1600));

  const js = (code) => win.webContents.executeJavaScript(code).catch((e) => {
    console.log('SCRIPT-ERROR:', String(e && e.message || e).slice(0, 300)); return null;
  });
  const shot = async (name) => {
    const img = await win.capturePage();
    const out = path.join(__dirname, '..', `corgi-${suffix}-${name}.png`);
    fs.writeFileSync(out, img.toPNG());
    console.log('saved', path.basename(out), img.getSize());
  };
  const key = (name, state) => js(`window.__test.emitEvent(JSON.stringify({
    type: 'keyboard.activity', timestamp: Date.now(), source: 'platform',
    payload: { name: ${JSON.stringify(name)}, state: '${state}', hand: 'left', keyCategory: 'letter' } }))`);

  await shot('idle');

  await key('a', 'down'); await key('s', 'down'); await key('d', 'down');
  await new Promise((r) => setTimeout(r, 320));
  await shot('typing');
  await key('a', 'up'); await key('s', 'up'); await key('d', 'up');
  await new Promise((r) => setTimeout(r, 600));

  await js(`${pose()} && ${pose()}.${mode === 'cat' ? "state()" : "happy(true)"}`);
  await new Promise((r) => setTimeout(r, 900));
  await shot('happy');
  await js(mode === 'cat' ? '1' : 'window.__corgiPose && window.__corgiPose.happy(false)');
  await new Promise((r) => setTimeout(r, 500));

  await js(`${pose()} && ${pose()}.sleep()`);
  await new Promise((r) => setTimeout(r, 1200));
  await shot('sleep');

  app.exit(0);
});
