/* 黑底外观预览：白色宠物在白底上看不清，单独出一张黑底四态图。
   用法: electron tools/pet_preview_black.js <adapter> [后缀]
   输出: <adapter>-<后缀>-黑底-<状态>.png（不透明黑底） */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.disableHardwareAcceleration();
const adapter = process.argv[2] || 'bichon';
const HEADROOM = { sphynx: 86, bengal: 46, abyssinian: 46,
  shiba: 140, husky: 140, golden: 140, samoyed: 140, bordercollie: 140,
  australian: 140, germanshepherd: 140, rural: 140, poodle: 140, bichon: 140 };
const CANVAS_H = 500 + (HEADROOM[adapter] || 0);

const suffix = process.argv[3] || 'black';
const POSE = {
  bichon: '__bichonPose', samoyed: '__samoyedPose',
  poodle: '__poodlePose', golden: '__goldenPose'
};
const pose = 'window.' + (POSE[adapter] || '__' + adapter + 'Pose');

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
    x: -2400, y: 0, width: 380, height: CANVAS_H, show: true, transparent: false, frame: false,
    hasShadow: false, backgroundColor: '#050505', skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  await new Promise((r) => setTimeout(r, 1600));

  const js = (code) => win.webContents.executeJavaScript(code).catch((e) => {
    console.log('SCRIPT-ERROR:', String((e && e.message) || e).slice(0, 300)); return null;
  });
  // 黑底：只留当前宠物与其道具，其余舞台/角标/齿轮全隐藏
  await js(`(function () {
    document.body.style.background = '#050505';
    document.querySelectorAll('[id$="-keyboard"], [id$="-mouse"]').forEach((el) => { el.style.display = 'none'; });
    const badge = document.getElementById('badge'); if (badge) badge.style.display = 'none';
    const handle = document.getElementById('settings-handle'); if (handle) handle.style.display = 'none';
    const typed = document.getElementById('typed'); if (typed) typed.style.display = 'none';
    const keep = 'pet-${adapter}';
    document.querySelectorAll('.pet-stage').forEach((el) => {
      el.style.display = (el.id === keep) ? 'block' : 'none';
    });
  })()`);
  await new Promise((r) => setTimeout(r, 400));

  const shot = async (name) => {
    const img = await win.capturePage();
    const out = path.join(__dirname, '..', `${adapter}-${suffix}-黑底-${name}.png`);
    fs.writeFileSync(out, img.toPNG());
    console.log('saved', path.basename(out), img.getSize());
  };
  const key = (name, state) => js(`window.__test.emitEvent(JSON.stringify({
    type: 'keyboard.activity', timestamp: Date.now(), source: 'platform',
    payload: { name: ${JSON.stringify(name)}, state: '${state}', hand: 'left', keyCategory: 'letter' } }))`);

  await shot('idle');
  await key('a', 'down'); await key('s', 'down'); await key('d', 'down');
  await new Promise((r) => setTimeout(r, 320));
  await shot('typing');
  await key('a', 'up'); await key('s', 'up'); await key('d', 'up');
  await new Promise((r) => setTimeout(r, 600));
  await js(`${pose} && ${pose}.happy(true)`);
  await new Promise((r) => setTimeout(r, 900));
  await shot('happy');
  await js(`${pose} && ${pose}.happy(false)`);
  await new Promise((r) => setTimeout(r, 500));
  await js(`${pose} && ${pose}.sleep()`);
  await new Promise((r) => setTimeout(r, 1300));
  await shot('sleep');
  app.exit(0);
});
