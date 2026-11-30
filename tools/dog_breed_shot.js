/* 抓一张「设置页 → 宠物 → 狗狗花色卡片」的截图（交付用）。
   用 tools/docs_stub.js 顶掉真实 window.cat，不读写用户配置。
   用法：electron tools/dog_breed_shot.js */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

app.disableHardwareAcceleration();

const ROOT = path.join(__dirname, '..');
const W = 860, H = 780;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    x: -2400, y: 0, width: W, height: H, show: true, frame: false, skipTaskbar: true,
    backgroundColor: '#f4f1ea',
    webPreferences: {
      preload: path.join(__dirname, 'settings_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });

  const js = async (code) => {
    try { return await win.webContents.executeJavaScript(code); } catch (e) {
      console.log('SCRIPT-ERROR:', String((e && e.message) || e).slice(0, 200));
      return null;
    }
  };

  await win.loadFile(path.join(ROOT, 'settings.html'), { search: '?lang=zh-CN' });
  await wait(800);

  for (let i = 0; i < 4; i++) {
    const iw = await js('innerWidth');
    if (!iw || Math.abs(iw - W) <= 1) break;
    win.webContents.setZoomFactor(win.webContents.getZoomFactor() * iw / W);
    await wait(350);
  }

  // 把「当前宠物」推成一只狗 —— 花色区就会列 11 种狗（不传 pets 字段，沿用原来的 16 只清单）
  await js(`window.__stub.pushActiveJson(JSON.stringify({ activeId: 'official.golden.default' })); 1`);
  await wait(500);
  const clicked = 'pushed';
  await js(`document.querySelector('.navitem[data-page="pet"]').click();
            document.getElementById('scroll').scrollTop = 0; 1`);
  await wait(450);

  const chips = await js(`[...document.querySelectorAll('#breedGrid .breed-chip .bname')]
      .map(n => n.textContent).join(',')`);
  const img = await win.capturePage();
  const out = path.join(ROOT, '设置页-狗狗花色.png');
  fs.writeFileSync(out, img.toPNG());
  console.log('clicked=', clicked, 'chips=', chips, 'saved', JSON.stringify(img.getSize()));
  app.exit(0);
});
