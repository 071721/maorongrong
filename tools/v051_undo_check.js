// EPIPE 防护：输出管道被关掉时 console.log 会抛 EPIPE，把主进程错误弹窗顶出来；
// 测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6 第一批第 2 条（撤销栈）端到端回归：起真实主进程 + 真实设置窗（隔离 APPDATA，不碰用户配置）。
   流程：改一次设置 → 读盘确认写进去了 → 点撤销 → 读盘必须回到改前的值。
   用法：electron tools/v051_undo_check.js  （必须先设好 APPDATA 指向临时目录，见 run 脚本） */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

let pass = 0, fail = 0;
function check(name, cond, got) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + ' — ' + JSON.stringify(got)); }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// 隔离校验：这条必须在「临时应用数据目录」里跑，绝不能碰真实配置
// （跑脚本时 Electron 的 app 名是 Electron，userData 自然落在 %APPDATA%\Electron，
//  和真实应用的 desktop-cat 目录分开；这里再断言一次，防止将来改成 . 启动后误伤）
const APPDATA = String(process.env.APPDATA || '');
if (/mr-undo-test/i.test(APPDATA) === false && !/Electron/.test(APPDATA)) {
  console.log('FAIL 没指到临时目录，拒绝在真实配置上跑');
  process.exit(2);
}

process.argv.push('--settings');
require('../main.js');   // 起真主进程（设置窗由 --settings 打开）

app.whenReady().then(async () => {
  await wait(2500);
  const sfile = path.join(app.getPath('userData'), 'cat-settings.json');
  const read = () => JSON.parse(fs.readFileSync(sfile, 'utf8'));
  let sw = BrowserWindow.getAllWindows().find((w) => String(w.webContents.getURL()).includes('settings.html'));
  if (!sw) { await wait(1500); sw = BrowserWindow.getAllWindows().find((w) => String(w.webContents.getURL()).includes('settings.html')); }
  if (!sw) { console.log('FAIL 设置窗没起来'); process.exit(3); }
  const js = (code) => sw.webContents.executeJavaScript(code, true);

  console.log('settings file:', sfile);
  check('起始 catSize = 100', read().catSize === 100, read().catSize);

  // 1) 正常改一次：100 → 120
  const r1 = await js(`window.cat.applySettings({ catSize: 120 })`);
  await wait(400);
  check('applySettings 返回 true', r1 === true, r1);
  check('盘上已是 120', read().catSize === 120, read().catSize);

  // 2) 撤销：必须回到 100（旧代码这里会留在 120）
  const r2 = await js(`window.cat.undoSettings()`);
  await wait(400);
  check('undoSettings 返回 ok', !!(r2 && r2.ok), r2);
  check('撤销后盘上回到 100', read().catSize === 100, read().catSize);

  // 3) 再改两项，撤销要整次回退（两项一起退）
  await js(`window.cat.applySettings({ catSize: 135, opacity: 88 })`);
  await wait(400);
  check('两项都写进去了', read().catSize === 135 && read().opacity === 88, read());
  const r3 = await js(`window.cat.undoSettings()`);
  await wait(400);
  const after = read();
  check('整次回退：catSize 回 100', after.catSize === 100, after.catSize);
  check('整次回退：opacity 回 100', after.opacity === 100, after.opacity);
  check('撤销栈又空了一层', !!(r3 && r3.ok), r3);

  // 4) 没有改动时撤销应返回 empty，不报 ok
  const r4 = await js(`window.cat.undoSettings()`);
  check('栈空时返回 ok:false', !!(r4 && r4.ok === false), r4);

  // 5) 恢复默认：不只改数据，运行态（窗口透明度）也必须跟着回默认
  const petWin = BrowserWindow.getAllWindows().find((w) => !String(w.webContents.getURL()).includes('settings.html'));
  await js(`window.cat.applySettings({ opacity: 50 })`);
  await wait(500);
  check('透明度改成 50（盘 + 窗口都生效）',
    read().opacity === 50 && Math.abs(petWin.getOpacity() - 0.5) < 0.03,
    { disk: read().opacity, win: petWin.getOpacity() });
  const r5 = await js(`window.cat.resetSettings(['opacity'])`);
  await wait(500);
  check('resetSettings 返回 ok', !!(r5 && r5.ok), r5);
  check('盘上透明度回 100', read().opacity === 100, read().opacity);
  check('窗口透明度真的回到 1.0（旧代码这里仍是 0.5）',
    Math.abs(petWin.getOpacity() - 1) < 0.03, petWin.getOpacity());

  console.log(`v051_undo_check: ${pass} passed, ${fail} failed`);
  app.exit(fail ? 1 : 0);
});

