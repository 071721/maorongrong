/* 甩毛连续帧（十只狗逐只验收用）
   用法: electron tools/shake_strip.js <adapter>
   输出: _甩毛帧/<adapter>-shake-00..09.png + <adapter>-shake-base.png / -after.png
   触发: window.__<adapter>Pose.shake()，帧间隔 80ms（10Hz 波形下能取到不同相位） */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.disableHardwareAcceleration();
const adapter = process.argv[2] || 'shiba';
const HEADROOM = { shiba: 70, husky: 70, golden: 70, samoyed: 70, bordercollie: 70,
  australian: 70, germanshepherd: 70, rural: 70, poodle: 70, bichon: 70 };
const CANVAS_H = 500 + (HEADROOM[adapter] || 0);
const OUT = path.join(__dirname, '..', '_甩毛帧');
const pose = 'window.__' + adapter + 'Pose';

process.env.TEST_MANIFEST = JSON.stringify({
  manifestVersion: 1, id: 'official.' + adapter + '.default', name: { 'zh-CN': adapter },
  version: '1.0.0', author: 't',
  runtime: { adapter, minVersion: '0.3.0' },
  appearance: { type: 'svg' }, animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
});

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    x: -2400, y: 0, width: 380, height: CANVAS_H, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: { preload: path.join(__dirname, 'glint_stub.js'), contextIsolation: true,
      nodeIntegration: false, backgroundThrottling: false }
  });
  win.webContents.on('console-message', (...args) => {
    const msg = args.find((a) => typeof a === 'string' && a.length > 0 && !/^file:|^http|Security Warning/.test(a));
    if (msg && /error|失败|Cannot/.test(msg)) console.log('[renderer]', String(msg).slice(0, 200));
  });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  await new Promise((r) => setTimeout(r, 1600));
  const js = (code) => win.webContents.executeJavaScript(code).catch((e) => {
    console.log('SCRIPT-ERROR:', String((e && e.message) || e).slice(0, 300)); return null;
  });

  // 只留本体：藏键盘鼠标徽标，其它舞台全隐
  await js(`(() => {
    document.querySelectorAll('[id$="-keyboard"], [id$="-mouse"]').forEach((el) => { el.style.display = 'none'; });
    ['badge','settings-handle','typed'].forEach((id) => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
    document.querySelectorAll('.pet-stage').forEach((el) => { if (el.id !== 'pet-${adapter}') el.style.display = 'none'; });
    document.body.style.background = 'transparent';
    return 1;
  })()`);
  await new Promise((r) => setTimeout(r, 500));

  const save = async (name) => {
    const img = await win.capturePage();
    fs.writeFileSync(path.join(OUT, `${adapter}-shake-${name}.png`), img.toPNG());
    const st = await js(`${pose} ? ${pose}.shakeState() : '?'`);
    console.log(name, 'state=', st);
    return st;
  };

  await save('base');
  const states = [];
  await js(`${pose} && ${pose}.shake()`);
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 80));
    states.push(await save(String(i).padStart(2, '0')));
  }
  await new Promise((r) => setTimeout(r, 700));
  const after = await save('after');
  console.log('states:', states.join(','), '| after:', after);
  app.exit(0);
});
