'use strict';
/* 抓当前整屏（含任务栏/托盘区），给 R17 探路用。参数：node electron tools/promo_grab.js <输出名> */
process.stdout.on('error', () => {});
const { app, desktopCapturer, screen } = require('electron');
const fs = require('fs');
const path = require('path');
if (process.env.ELECTRON_RUN_AS_NODE) delete process.env.ELECTRON_RUN_AS_NODE;

app.whenReady().then(async () => {
  const name = process.argv[2] || 'grab';
  const d = screen.getPrimaryDisplay();
  const scale = d.scaleFactor || 1;
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: Math.round(d.size.width * scale), height: Math.round(d.size.height * scale) }
  });
  const out = path.join(app.getPath('temp'), 'mr-promo', 'still', name + '.png');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, sources[0].thumbnail.toPNG());
  console.log('GRAB', out, sources[0].thumbnail.getSize().width + 'x' + sources[0].thumbnail.getSize().height);
  app.quit();
});
