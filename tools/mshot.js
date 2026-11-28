// 通用移动尺寸截图：node tools/mshot.js <页面> <输出名> [宽] [高]
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const page = process.argv[2];
const out = process.argv[3] || 'shot.png';
const w = Number(process.argv[4] || 390);
const h = Number(process.argv[5] || 844);
const evalJs = process.argv[6] || '';
const zoom = Number(process.argv[7] || 1);

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: w, height: h, x: -2400, y: 0, show: true, skipTaskbar: true,
    transparent: false, frame: false, backgroundColor: '#ffffff',
    webPreferences: { backgroundThrottling: false, zoomFactor: zoom }
  });
  const logs = [];
  win.webContents.on('console-message', (_e, lvl, msg) => {
    if (lvl >= 2) logs.push(lvl + ': ' + msg);
  });
  await win.loadFile(path.join(__dirname, '..', page));
  await new Promise(r => setTimeout(r, 1400));
  if (evalJs) {
    await win.webContents.executeJavaScript(evalJs);
    await new Promise(r => setTimeout(r, 1200));
  }
  const img = await win.capturePage();
  fs.writeFileSync(path.join(__dirname, '..', out), img.toPNG());
  const vw = await win.webContents.executeJavaScript('innerWidth+"x"+innerHeight');
  console.log('saved', out, img.getSize(), 'css:', vw);
  if (logs.length) console.log(logs.slice(0, 6).join('\n'));
  app.quit();
});
