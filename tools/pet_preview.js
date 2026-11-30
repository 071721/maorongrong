/* 任意宠物的外观预览（离屏）：抓 idle / typing / happy / sleep 四张图
   用法: electron tools/pet_preview.js <adapter> [后缀]
   输出: <adapter>-<后缀>-<状态>.png（透明底）
   adapter 取 cat / corgi / sphynx / bengal / ragdoll / abyssinian，与 manifest.runtime.adapter 一致。 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.disableHardwareAcceleration();
const adapter = process.argv[2] || 'corgi';
const HEADROOM = { sphynx: 86, bengal: 46, abyssinian: 46,
  shiba: 140, husky: 140, golden: 140, samoyed: 140, bordercollie: 140,
  australian: 140, germanshepherd: 140, rural: 140, poodle: 140, bichon: 140 };
const CANVAS_H = 500 + (HEADROOM[adapter] || 0);

const suffix = process.argv[3] || 'now';
const DOGS = ['shiba', 'husky', 'golden', 'samoyed', 'bordercollie', 'australian',
  'germanshepherd', 'rural', 'poodle', 'bichon'];
const POSE = {
  cat: '__catPose', corgi: '__corgiPose', sphynx: '__sphynxPose',
  bengal: '__bengalPose', ragdoll: '__ragdollPose', abyssinian: '__abyssinianPose'
};
DOGS.forEach((id) => { POSE[id] = '__' + id + 'Pose'; });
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
    x: -2400, y: 0, width: 380, height: CANVAS_H, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  win.webContents.on('console-message', (...args) => {
    const msg = args.find((a) => typeof a === 'string' && a.length > 0 && !/^file:|^http|Security Warning/.test(a));
    if (msg && /error|失败|Cannot|undefined/.test(msg)) console.log('[renderer]', String(msg).slice(0, 200));
  });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  await new Promise((r) => setTimeout(r, 1600));

  const js = (code) => win.webContents.executeJavaScript(code).catch((e) => {
    console.log('SCRIPT-ERROR:', String((e && e.message) || e).slice(0, 300)); return null;
  });
  const shot = async (name) => {
    const img = await win.capturePage();
    const out = path.join(__dirname, '..', `${adapter}-${suffix}-${name}.png`);
    fs.writeFileSync(out, img.toPNG());
    console.log('saved', path.basename(out), img.getSize());
  };
  const key = (name, state) => js(`window.__test.emitEvent(JSON.stringify({
    type: 'keyboard.activity', timestamp: Date.now(), source: 'platform',
    payload: { name: ${JSON.stringify(name)}, state: '${state}', hand: 'left', keyCategory: 'letter' } }))`);

  const mounted = await js(`(() => {
    const on = document.querySelector('.pet-stage[style*="display: none"]');
    const stages = [...document.querySelectorAll('.pet-stage')].filter(s => s.style.display !== 'none');
    return stages.map(s => s.id).join(',');
  })()`);
  console.log('stage:', mounted);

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
