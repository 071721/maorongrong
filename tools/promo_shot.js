'use strict';
/* 单帧定版抓图：给 R02 补一张缅因猫（02_截图 里的「缅因猫特写」带白底，无法叠到桌面）。
   用法：electron tools/promo_shot.js   → %TEMP%\mr-promo\still\maine.png（960×1264 透明） */
process.stdout.on('error', () => {});
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
if (process.env.ELECTRON_RUN_AS_NODE) delete process.env.ELECTRON_RUN_AS_NODE;

const ROOT = path.join(__dirname, '..');
const OUT = path.join(app.getPath('temp'), 'mr-promo', 'still');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// settings.js 里的缅因预设（pattern: mainecoon）
const MAINE = {
  fur: '#aeb4b0', fur2: '#5c665f', fur3: '#8f968f', pattern: 'mainecoon', marks: [],
  pawColor: '#f2f1ea', armEdgeColor: '#3c4249', iris: '#8a9a4b', irisR: '#8a9a4b',
  showKeyboard: true, showMouse: true, whiteEdge: true, sleepMin: 0
};

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  process.env.TEST_PROPS = JSON.stringify({ adapter: 'cat', settings: MAINE });
  const win = new BrowserWindow({
    x: -3200, y: 0, width: 480, height: 820, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,    webPreferences: {
      preload: path.join(__dirname, 'promo_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  await win.loadFile(path.join(ROOT, 'index.html'));
  await wait(1600);
  const dbg = win.webContents.debugger;
  dbg.attach('1.3');
  await new Promise((resolve) => {
    const onMsg = (e, method, params) => {
      if (method !== 'Page.screencastFrame') return;
      const buf = Buffer.from(params.data, 'base64');
      fs.writeFileSync(path.join(OUT, 'maine.png'), buf);
      dbg.sendCommand('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {});
      dbg.removeListener('message', onMsg);
      resolve();
    };
    dbg.on('message', onMsg);
    dbg.sendCommand('Page.startScreencast', { format: 'png', quality: 100, everyNthFrame: 1 });
  });
  try { await dbg.sendCommand('Page.stopScreencast'); dbg.detach(); } catch (_) {}
  console.log('SHOT', path.join(OUT, 'maine.png'));
  win.destroy();
  app.quit();
});
