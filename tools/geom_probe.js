/* 临时几何探针：看耳朵的实际 CTM 与包裹层 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
app.disableHardwareAcceleration();
process.env.TEST_MANIFEST = JSON.stringify({ manifestVersion: 1, id: 'official.shiba.default',
  name: { 'zh-CN': 't' }, version: '1.0.0', author: 't',
  runtime: { adapter: 'shiba', minVersion: '0.3.0' }, appearance: { type: 'svg' },
  animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction'] });
app.whenReady().then(async () => {
  const win = new BrowserWindow({ x: -2400, y: 0, width: 380, height: 546, show: true, transparent: true,
    frame: false, webPreferences: { preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true, nodeIntegration: false } });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  await new Promise((r) => setTimeout(r, 1500));
  const out = await win.webContents.executeJavaScript(`(() => {
    const ear = document.querySelector('#shiba-earL path');
    const m = ear.getCTM();
    const svg = document.querySelector('#pet-shiba svg');
    const sr = svg.getBoundingClientRect();
    const chain = [];
    let n = ear;
    while (n && n.tagName !== 'svg') { chain.push(n.id || n.getAttribute('transform') || n.tagName); n = n.parentElement; }
    return JSON.stringify({ ctm: [m.a, m.b, m.c, m.d, m.e, m.f], chain,
      svgTop: sr.top, svgH: sr.height, svgW: sr.width, innerH: innerHeight, dpr: devicePixelRatio });
  })()`);
  console.log(out);
  app.exit(0);
});
