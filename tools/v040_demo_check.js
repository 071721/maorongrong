// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.4.0 演示功能离屏验证：演示摸头 / 打字 / 甩毛是否真的驱动适配器。
   用法：electron tools/v040_demo_check.js */
const { app, BrowserWindow } = require('electron');
const path = require('path');
app.disableHardwareAcceleration();

let pass = 0, fail = 0;
const check = (name, ok, got) => {
  if (ok) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + ' — ' + JSON.stringify(got)); }
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const mk = (id, adapter, name, species) => JSON.stringify({
  manifestVersion: 1, id, name: { 'zh-CN': name }, version: '1.0.0', author: 't', species,
  runtime: { adapter, minVersion: '0.3.0' }, appearance: { type: 'svg' },
  animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
});
const demo = (win, kind, token, end) => win.webContents.executeJavaScript(
  `window.__test.emitEvent(${JSON.stringify(JSON.stringify({
    type: 'runtime.demo', payload: { kind, token, end: !!end }
  }))}); true`);

async function open(manifest) {
  process.env.TEST_MANIFEST = manifest;
  const win = new BrowserWindow({
    x: -2400, y: 0, width: 500, height: 680, show: true, frame: false, skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  await wait(500);
  return win;
}

app.whenReady().then(async () => {
  const catWin = await open(mk('official.cat.default', 'cat', '毛茸茸', 'cat'));
  await demo(catWin, 'pet', 'pet-1', false);
  await wait(120);
  const petOn = await catWin.webContents.executeJavaScript(`document.body.classList.contains('petting')`);
  await demo(catWin, 'pet', 'pet-1', true);
  await wait(120);
  const petOff = await catWin.webContents.executeJavaScript(`document.body.classList.contains('petting')`);
  check('D1 演示摸头让猫咪进入摸头状态', petOn === true, petOn);
  check('D2 演示结束后恢复', petOff === false, petOff);

  await demo(catWin, 'typing', 'typing-1', false);
  await wait(420);
  const keysDown = await catWin.webContents.executeJavaScript(`document.querySelectorAll('#pet-cat .key.down').length`);
  await demo(catWin, 'typing', 'typing-1', true);
  await wait(150);
  const keysAfter = await catWin.webContents.executeJavaScript(`document.querySelectorAll('#pet-cat .key.down').length`);
  check('D3 演示打字让键盘键位按下', keysDown > 0, keysDown);
  check('D4 演示结束松开所有键', keysAfter === 0, keysAfter);
  catWin.close();

  const dogWin = await open(mk('official.corgi.default', 'corgi', '柯基', 'dog'));
  const before = await dogWin.webContents.executeJavaScript(`window.__corgiPose && window.__corgiPose.shakeState()`);
  await demo(dogWin, 'personality', 'shake-1', false);
  await wait(140);
  const after = await dogWin.webContents.executeJavaScript(`window.__corgiPose && window.__corgiPose.shakeState()`);
  check('D5 演示性格触发狗狗甩毛', before === 'idle' && after !== 'idle', { before, after });
  dogWin.close();

  console.log('v040 演示功能：' + pass + ' 项通过，' + fail + ' 项失败');
  app.exit(fail ? 1 : 0);
});
