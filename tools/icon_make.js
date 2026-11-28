/* 生成托盘图标：electron tools/icon_make.js */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    x: -2200, y: 0, width: 512, height: 512, show: true,
    transparent: true, backgroundColor: '#00000000',
    webPreferences: { offscreen: true, backgroundThrottling: false }
  });
  await win.loadFile(path.join(__dirname, 'icon_make.html'));
  await new Promise(r => setTimeout(r, 500));
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname, '..', 'docs', '图标-暖米白.png'), img.toPNG());
  console.log('saved', img.getSize());
  app.quit();
});
