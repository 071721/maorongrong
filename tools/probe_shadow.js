/* 一次性探针：确认「前臂旁边的椭圆阴影」来源 —— 对比隐藏大腿 hint 前后的渲染。
   用法: env -u ELECTRON_RUN_AS_NODE ./node_modules/.bin/electron tools/probe_shadow.js */
const { app, BrowserWindow } = require('electron');
const path = require('path');

app.disableHardwareAcceleration();
const ROOT = path.join(__dirname, '..');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    x: -2400, y: 0, width: 760, height: 1120, show: true, frame: false, skipTaskbar: true,
    backgroundColor: '#ffffff',
    webPreferences: { contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  });
  const js = async (code) => {
    try { return await win.webContents.executeJavaScript(code); } catch (e) {
      console.log('SCRIPT-ERROR:', String((e && e.message) || e).slice(0, 300)); return null;
    }
  };
  await win.loadFile(path.join(ROOT, 'index.html'));
  await new Promise((r) => setTimeout(r, 1200));

  await js(`(() => {
    document.querySelectorAll('.pet-stage').forEach((el) => { el.style.display = 'none'; });
    const shiba = document.getElementById('pet-shiba');
    shiba.style.display = 'block';
    shiba.style.transform = 'scale(1.6)';
    shiba.style.transformOrigin = '50% 70%';
    document.body.style.background = '#888888';
    return 1;
  })()`);
  await new Promise((r) => setTimeout(r, 500));
  let img = await win.capturePage();
  require('fs').writeFileSync(path.join(ROOT, '_迭代中间图', 'probe-shadow-on.png'), img.toPNG());

  await js(`(() => {
    // 隐藏柴犬大腿 hint（shiba-bodyg 里两个 opacity=.4 的浅色椭圆路径）
    const g = document.querySelector('#shiba-bodyg');
    const hints = g.querySelectorAll('path[opacity=".4"]');
    hints.forEach((p) => { p.setAttribute('opacity', '0'); });
    return hints.length;
  })()`);
  await new Promise((r) => setTimeout(r, 300));
  img = await win.capturePage();
  require('fs').writeFileSync(path.join(ROOT, '_迭代中间图', 'probe-shadow-off.png'), img.toPNG());
  console.log('done');
  app.exit(0);
});
