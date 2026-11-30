/* 一次性快拍：指定宠物静态截图（验证 v0.3.6d 改动用）
   用法: electron tools/probe_shot.js shiba|corgi|rd|mainecoon out.png */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
app.disableHardwareAcceleration();
const pet = process.argv[2] || 'shiba';
const out = process.argv[3] || ('_迭代中间图/probe-' + pet + '.png');
const maine = pet === 'mainecoon';
if (maine) {
  process.env.TEST_MANIFEST = JSON.stringify({
    manifestVersion: 1, id: 'official.cat.default', name: { 'zh-CN': 'cat' },
    version: '1.0.0', author: 't', runtime: { adapter: 'cat', minVersion: '0.3.0' },
    appearance: { type: 'svg' }, animations: { idle: { type: 'native' } },
    capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
  });
  process.env.TEST_PROPS = JSON.stringify({
    fur: '#aeb4b0', fur2: '#5c665f', fur3: '#8f968f', pattern: 'mainecoon',
    pawColor: '#f2f1ea', armEdgeColor: '#3c4249', iris: '#8a9a4b'
  });
}
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    x: -2400, y: 0, width: 380, height: 580, show: true, transparent: !maine, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, maine ? 'glint_stub.js' : 'glint_stub.js'),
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
    ['badge','settings-handle','typed'].forEach((id) => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
    document.querySelectorAll('.pet-stage').forEach((el) => { el.style.display = 'none'; });
    const stage = document.getElementById('pet-${pet === 'mainecoon' ? 'cat' : pet}');
    if (stage) stage.style.display = 'block';
    document.body.style.background = 'transparent';
    return 1;
  })()`);
  await new Promise((r) => setTimeout(r, 800));
  const img = await win.capturePage();
  fs.writeFileSync(out, img.toPNG());
  console.log('saved', out, JSON.stringify(img.getSize()));
  app.exit(0);
});
