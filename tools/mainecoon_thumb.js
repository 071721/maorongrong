/* 缅因猫缩略图：本体是猫咪包的 mainecoon 花纹，用 TEST_PROPS 注入 pattern 后拍猫咪。
   v0.3.6d：只注 pattern 会落到默认黑猫 —— 这里注入的是 settings.js FURS 里
   缅因猫那一套完整花色（银灰虎斑 + 白胸白爪），和用户点花色卡时的效果一致。
   用法: electron tools/mainecoon_thumb.js   →  assets/pets/mainecoon.png（透明底未裁剪） */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.disableHardwareAcceleration();
const CANVAS_H = 500 + 46;   // 缅因猫耳朵高，与 main.js HEADROOM.mainecoon 一致

process.env.TEST_MANIFEST = JSON.stringify({
  manifestVersion: 1,
  id: 'official.cat.default',
  name: { 'zh-CN': 'cat' },
  version: '1.0.0', author: 't',
  runtime: { adapter: 'cat', minVersion: '0.3.0' },
  appearance: { type: 'svg' },
  animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
});
process.env.TEST_PROPS = JSON.stringify({
  fur: '#aeb4b0', fur2: '#5c665f', fur3: '#8f968f', pattern: 'mainecoon',
  pawColor: '#f2f1ea', armEdgeColor: '#3c4249', iris: '#8a9a4b'
});

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    x: -2400, y: 0, width: 380, height: CANVAS_H, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  await new Promise((r) => setTimeout(r, 1500));
  const js = (code) => win.webContents.executeJavaScript(code).catch((e) => {
    console.log('SCRIPT-ERROR:', String((e && e.message) || e).slice(0, 200)); return null;
  });
  await js(`(() => {
    document.querySelectorAll('[id$="-keyboard"], [id$="-mouse"]').forEach((el) => { el.style.display = 'none'; });
    const badge = document.getElementById('badge'); if (badge) badge.style.display = 'none';
    const handle = document.getElementById('settings-handle'); if (handle) handle.style.display = 'none';
    const typed = document.getElementById('typed'); if (typed) typed.style.display = 'none';
    document.querySelectorAll('.pet-stage').forEach((el) => { if (el.id !== 'pet-cat') el.style.display = 'none'; });
    document.body.style.background = 'transparent';
    return 1;
  })()`);
  await new Promise((r) => setTimeout(r, 900));
  const img = await win.capturePage();
  const out = path.join(__dirname, '..', 'assets', 'pets', 'mainecoon.png');
  fs.writeFileSync(out, img.toPNG());
  console.log('saved', out, img.getSize());
  app.exit(0);
});
