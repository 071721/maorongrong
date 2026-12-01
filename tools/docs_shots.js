/* 重拍 docs/ 里的设置页截图（中文 / 英文 / 日语）。
   用 tools/docs_stub.js 顶掉真实的 window.cat，所以不会读写用户配置，
   也不会改应用当前语言；窗口按真实设置的 860×780 出图。
   用法：electron tools/docs_shots.js */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.disableHardwareAcceleration();

const ROOT = path.join(__dirname, '..');
const W = 860, H = 780;
const SHOTS = [
  ['zh-CN', '设置页-中文.png', 'pet'],
  ['en', '设置页-英文.png', 'pet'],
  ['ja', '设置页-日语.png', 'pet'],
  ['zh-CN', '设置页-窗口-中文.png', 'window'],
  ['en', '设置页-窗口-英文.png', 'window'],
  ['zh-CN', '设置页-外观-中文.png', 'look'],
];

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    x: -2400, y: 0, width: W, height: H, show: true, frame: false, skipTaskbar: true,
    backgroundColor: '#f4f1ea',
    webPreferences: {
      preload: path.join(__dirname, 'docs_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });

  const js = async (code) => {
    try { return await win.webContents.executeJavaScript(code); } catch (e) {
      console.log('SCRIPT-ERROR:', String(e && e.message || e).slice(0, 200));
      return null;
    }
  };

  // 离屏窗口在部分机器上按 2 倍缩放分配，CSS 视口会比窗口小一半；
  // 这里按实测视口反推缩放系数，保证和真实窗口一样是 860 CSS px 宽。
  async function fitViewport() {
    for (let i = 0; i < 4; i++) {
      const iw = await js('innerWidth');
      if (!iw) return;
      if (Math.abs(iw - W) <= 1) return;
      const cur = win.webContents.getZoomFactor();
      win.webContents.setZoomFactor(cur * iw / W);
      await wait(350);
    }
  }

  const outDir = path.join(ROOT, 'docs');
  for (const [lang, file, page] of SHOTS) {
    await win.loadFile(path.join(ROOT, 'settings.html'), { search: '?lang=' + encodeURIComponent(lang) });
    await wait(750);
    await fitViewport();
    await js(`document.querySelector('.navitem[data-page="${page || 'pet'}"]').click(); 1`);
    await wait(350);
    // 外观页：滚到「花色」的纹理卡片，让截图正好落在新改动上
    if (page === 'look') {
      await js(`document.querySelector('#patternRow').scrollIntoView({ block: 'center' }); 1`);
      await wait(250);
    }
    const img = await win.capturePage();
    fs.writeFileSync(path.join(outDir, file), img.toPNG());
    console.log('saved', file, JSON.stringify(img.getSize()), 'lang=', await js('document.documentElement.lang'));
  }

  app.exit(0);
});
