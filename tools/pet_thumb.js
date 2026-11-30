/* 宠物缩略图（离屏）：给设置页的角色卡片抓一张宠物静态图（隐藏键盘/鼠标道具）
   用法: electron tools/pet_thumb.js <adapter> [输出文件名]
        adapter 取 cat / corgi / sphynx / bengal / ragdoll / abyssinian，输出文件默认同名
   输出: assets/pets/<输出文件名>.png（透明底，未裁剪，裁剪交给后面的 PIL 步骤） */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.disableHardwareAcceleration();
const adapter = process.argv[2] || 'corgi';
const HEADROOM = { sphynx: 86, bengal: 46, abyssinian: 46,
  shiba: 60, husky: 60, golden: 60, samoyed: 60, bordercollie: 60,
  australian: 60, germanshepherd: 60, rural: 60, poodle: 60, bichon: 60 };
const CANVAS_H = 500 + (HEADROOM[adapter] || 0);

const outName = process.argv[3] || adapter;

process.env.TEST_MANIFEST = JSON.stringify({
  manifestVersion: 1,
  id: 'official.' + adapter + '.default',
  name: { 'zh-CN': adapter },
  version: '1.0.0',
  author: 't',
  runtime: { adapter, minVersion: '0.3.0' },
  appearance: { type: 'svg' },
  animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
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
  // 只留宠物本体：道具层、其它宠物、角标都藏起来
  await js(`(() => {
    document.querySelectorAll('[id$="-keyboard"], [id$="-mouse"]').forEach((el) => {
      el.style.display = 'none';
    });
    const badge = document.getElementById('badge'); if (badge) badge.style.display = 'none';
    const handle = document.getElementById('settings-handle'); if (handle) handle.style.display = 'none';
    const typed = document.getElementById('typed'); if (typed) typed.style.display = 'none';
    const keep = 'pet-${adapter}';
    document.querySelectorAll('.pet-stage').forEach((el) => {
      if (el.id !== keep) el.style.display = 'none';
    });
    document.body.style.background = 'transparent';
    return 1;
  })()`);
  await new Promise((r) => setTimeout(r, 900));
  const img = await win.capturePage();
  const dir = path.join(__dirname, '..', 'assets', 'pets');
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, outName + '.png');
  fs.writeFileSync(out, img.toPNG());
  console.log('saved', out, img.getSize());
  app.exit(0);
});
