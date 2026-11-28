/* 本地验证用：离屏渲染桌宠的「舔毛 / 睡觉」姿势。
   用法: electron tools/pose_shot.js groom|sleep <prefix> [frames] [intervalMs]
   会存成 <prefix>-0.png ...  */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const pose = process.argv[2] || 'groom';
const prefix = process.argv[3] || 'pose';
const frames = Number(process.argv[4] || 6);
const interval = Number(process.argv[5] || 70);
const winW = Number(process.env.SHOT_W || 380);
const winH = Number(process.env.SHOT_H || 500);

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    x: -2200, y: 0, width: winW, height: winH, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  await new Promise((r) => setTimeout(r, 900));
  if (pose !== 'none') {
    const shut = process.env.POSE_EYES_SHUT === '1' ? ', true'
      : (process.env.POSE_EYES_SHUT === '0' ? ', false' : '');
    await win.webContents.executeJavaScript(`window.__catPose && window.__catPose.${pose}` +
      (pose === 'groom' ? `('L'${shut})` : '()'));
  }
  await new Promise((r) => setTimeout(r, 1000));   // 等姿势插值到位
  for (let i = 0; i < frames; i++) {
    const img = await win.webContents.capturePage();
    const out = `${prefix}-${i}.png`;
    fs.writeFileSync(path.join(__dirname, '..', out), img.toPNG());
    console.log('saved', out);
    await new Promise((r) => setTimeout(r, interval));
  }
  app.quit();
});
