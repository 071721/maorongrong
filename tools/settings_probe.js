/* 设置页布局探针：输出一行紧凑数据，避免控制台折行看错 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    x: 60, y: 40, width: 900, height: 800, show: true, frame: false, skipTaskbar: true,
    useContentSize: true,
    webPreferences: { preload: path.join(__dirname, 'settings_stub.js'), contextIsolation: true, nodeIntegration: false }
  });
  await win.loadFile(path.join(__dirname, '..', 'settings.html'));
  await new Promise((r) => setTimeout(r, 1200));
  const out = await win.webContents.executeJavaScript(`(() => {
    const box = (el) => {
      if (!el) return 'null';
      const r = el.getBoundingClientRect();
      return [Math.round(r.width), Math.round(r.height)].join('x');
    };
    const card = document.querySelector('#petGrid .petcard');
    const thumb = card && card.querySelector('.thumb');
    const cs = thumb && getComputedStyle(thumb);
    return [
      'iw=' + innerWidth + ' ih=' + innerHeight + ' dpr=' + devicePixelRatio,
      'scroll=' + box(document.getElementById('scroll')),
      'grid=' + box(document.getElementById('petGrid')),
      'card=' + box(card),
      'thumb=' + box(thumb),
      'thumbDisp=' + (cs ? cs.display : '?'),
      'thumbH=' + (cs ? cs.height : '?'),
      'bg=' + (cs ? cs.backgroundImage.slice(0, 40) : '?')
    ].join(' | ');
  })()`);
  console.log('PROBE ' + out);
  app.exit(0);
});
