/* 本地验证用：离屏渲染桌宠，检查眼睛高光。用法:
   electron tools/glint_shot.js -60 -35 100 out.png */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const [gx, gy, gs] = [process.argv[2] || -60, process.argv[3] || -35, process.argv[4] || 100];
const out = process.argv[5] || 'glint.png';
process.env.TEST_PROPS = JSON.stringify({
  glintX: Number(gx), glintY: Number(gy), glintSize: Number(gs)
});

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 380, height: 500, show: false, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  await new Promise((r) => setTimeout(r, 1200));
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname, '..', out), img.toPNG());
  console.log('saved', out, img.getSize());
  app.quit();
});
