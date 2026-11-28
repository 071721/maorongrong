/* 本地验证用：离屏渲染设置页，按语言各截一张图（不影响正在运行的桌宠）
   用法: electron tools/i18n_shot.js ja  → lang-ja.png */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const lang = process.argv[2] || 'ja';
process.env.TEST_LANG = lang;

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 430, height: 780, show: false,
    webPreferences: {
      preload: path.join(__dirname, 'i18n_stub.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  await win.loadFile(path.join(__dirname, '..', 'settings.html'));
  if (process.env.TEST_TALL) win.setContentSize(430, 2100);
  await new Promise((r) => setTimeout(r, 900));
  const img = await win.webContents.capturePage();
  const out = path.join(__dirname, '..', `lang-${lang}.png`);
  fs.writeFileSync(out, img.toPNG());
  console.log('saved', out);
  app.quit();
});
