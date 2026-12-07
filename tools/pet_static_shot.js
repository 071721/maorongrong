// 静态并列截图：把 index.html 里若干个 pet-stage 原样抠出来，横排白底抓图。
// 用法：electron tools/pet_static_shot.js <out.png> <id1> <id2> ...
// 仅用于人工看形状，不参与回归。
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const [out, ...ids] = process.argv.slice(2);
if (!out || ids.length === 0) {
  console.log('usage: electron tools/pet_static_shot.js <out.png> <id...>');
  app.exit(2);
}

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const at = html.indexOf('<!-- >>> NEW-FOXES');
const end = html.indexOf('<!-- <<< NEW-FOXES');
const zones = [
  html,
  at >= 0 && end > at ? html.slice(at, end) : ''
];

function one(id) {
  for (const zone of zones) {
    const i = zone.indexOf('<div id="pet-' + id + '"');
    if (i < 0) continue;
    const j = zone.indexOf('<div id="pet-', i + 5);
    return zone.slice(i, j < 0 ? zone.length : j).trim();
  }
  return '';
}

const COLS = Number(process.env.SHOT_COLS || 3);
const SCALE = Number(process.env.SHOT_SCALE || 1);
const cellW = 520, cellH = Number(process.env.SHOT_CELLH || 660), stageTop = 96;
const cells = ids.map((id) => {
  const seg = one(id);
  if (!seg) console.log('MISSING', id);
  return `<div class="cell"><div class="inner">${seg}<div class="label">${id}</div></div></div>`;
}).join('\n');

const page = `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;background:#fff;}
  #grid{display:flex;flex-wrap:wrap;width:${520 * Math.min(ids.length, 3)}px;}
  .cell{width:${cellW}px;height:${cellH}px;position:relative;outline:1px dashed #e6e8eb;}
  .cell .pet-stage{display:block!important;position:absolute;left:40px;top:${stageTop}px;width:380px;height:500px;}
  .cell svg{width:380px;height:500px;overflow:visible;}
  .label{position:absolute;right:8px;bottom:4px;font:600 13px "Segoe UI",sans-serif;color:#9aa0a6}
</style></head><body><div id="grid">
${cells}
</div></body></html>`;

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const cols = Math.min(ids.length, COLS);
  const rows = Math.ceil(ids.length / COLS);
  const win = new BrowserWindow({
    x: 20, y: 10, width: 520 * SCALE * cols, height: cellH * SCALE * rows, show: true, frame: false,
    backgroundColor: '#ffffff', skipTaskbar: true
  });
  const tmp = path.join(ROOT, 'docs', '.pet-shot.html');
  fs.writeFileSync(tmp, page, 'utf8');
  await win.loadFile(tmp);
  await new Promise((r) => setTimeout(r, 900));
  const img = await win.capturePage();
  fs.writeFileSync(path.join(ROOT, 'docs', out), img.toPNG());
  console.log('saved docs/' + out, img.getSize());
  try { fs.unlinkSync(tmp); } catch (_) { /* ignore */ }
  app.exit(0);
});
setTimeout(() => { console.log('TIMEOUT'); app.exit(1); }, 25000);
