/* 甩毛/吐舌连续帧捕获（v0.4 共通行为验证用）
   用法: electron tools/shake_frames.js
   输出: _甩毛帧/shake-XX.png（甩毛 1s 内连续帧） + tongue-XX.png（吐舌帧） + strip.png */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
app.disableHardwareAcceleration();
const OUT = path.join(__dirname, '..', '_甩毛帧');
// 激活柯基宠物包（否则默认是猫，柯基适配器不会初始化）
process.env.TEST_MANIFEST = JSON.stringify({
  manifestVersion: 1, id: 'official.corgi.default', name: { 'zh-CN': '柯基' },
  version: '1.0.0', author: 't', runtime: { adapter: 'corgi', minVersion: '0.3.0' },
  appearance: { type: 'svg' }, animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
});

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    x: -2400, y: 0, width: 380, height: 580, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: { preload: path.join(__dirname, 'glint_stub.js'), contextIsolation: true,
      nodeIntegration: false, backgroundThrottling: false }
  });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  await new Promise((r) => setTimeout(r, 1800));
  const js = (code) => win.webContents.executeJavaScript(code).catch((e) => {
    console.log('SCRIPT-ERROR:', String((e && e.message) || e).slice(0, 300)); return null;
  });

  // 只留柯基本体
  await js(`(() => {
    document.querySelectorAll('[id$="-keyboard"], [id$="-mouse"]').forEach((el) => { el.style.display = 'none'; });
    ['badge','settings-handle','typed'].forEach((id) => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
    document.querySelectorAll('.pet-stage').forEach((el) => { if (el.id !== 'pet-corgi') el.style.display = 'none'; });
    document.body.style.background = 'transparent';
    return 1;
  })()`);
  await new Promise((r) => setTimeout(r, 600));

  const save = async (name) => {
    const img = await win.capturePage();
    fs.writeFileSync(path.join(OUT, name), img.toPNG());
    const p = await js('window.__corgiPose ? window.__corgiPose.shakeState() : "?"');
    console.log(name, 'shakeState=', p);
  };

  // 基准帧
  await save('base.png');

  // 甩毛：触发后连续抓帧（整个 ~1s）
  await js('window.__corgiPose.shake()');
  await new Promise((r) => setTimeout(r, 60));
  for (let i = 1; i <= 9; i++) {
    await save(`shake-${String(i).padStart(2, '0')}.png`);
    await new Promise((r) => setTimeout(r, 85));
  }
  // 结束后恢复帧（确认无残留）
  await new Promise((r) => setTimeout(r, 500));
  await save('after.png');

  // 吐舌：开心态两帧（喘动相位不同）
  await js('window.__corgiPose.happy(true)');
  await new Promise((r) => setTimeout(r, 700));
  await save('tongue-01.png');
  await new Promise((r) => setTimeout(r, 160));
  await save('tongue-02.png');
  await js('window.__corgiPose.happy(false)');
  await new Promise((r) => setTimeout(r, 400));
  await save('tongue-off.png');

  app.exit(0);
});
