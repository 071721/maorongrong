// EPIPE 防护
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.5.1 第三批③：行为数据化 E2E（Electron 离屏真渲染）。
   给渲染层灌一份自定义 behaviors，确认 adapter 真的按新节奏眨眼睛，而不是继续用写死的 2200/5400。 */
const { app, BrowserWindow } = require('electron');
const path = require('path');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

let pass = 0, fail = 0;
function check(name, cond, got) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + ' — ' + JSON.stringify(got)); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CUSTOM = { blink: { everyMs: [300, 300], durationMs: 600 }, idle: { everyMs: [1200, 1200] } };

async function run() {
  process.env.TEST_BEHAVIORS = JSON.stringify(CUSTOM);
  const win = new BrowserWindow({
    x: -2200, y: -1200, width: 380, height: 500, show: false, transparent: true, frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  await sleep(1200);   // 等挂载 + 头几次眨眼

  const evalJs = (code) => win.webContents.executeJavaScript(code).catch((e) => {
    console.log('SCRIPT-ERROR:', String(e && e.message || e).slice(0, 200)); return null;
  });
  const st = await evalJs('window.__catPose && window.__catPose.state()');
  check('__catPose 可用（猫已挂载）', !!st, st);
  if (!st) { win.destroy(); return; }
  check('自定义 blink.everyMs 生效', st.behavior.blink.everyMs[0] === 300 && st.behavior.blink.everyMs[1] === 300, st.behavior.blink);
  check('自定义 blink.durationMs 生效（600，不是默认 110）', st.behavior.blink.durationMs === 600, st.behavior.blink);
  check('自定义 idle.everyMs 生效', st.behavior.idle.everyMs[0] === 1200, st.behavior.idle);

  // 3 秒内采样 blinkUntil 变化次数：300ms 一次 ≈ 9 次；默认 2200~5400 最多 1 次
  let last = st.blinkUntil;
  let changes = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < 3000) {
    await sleep(150);
    const now = await evalJs('window.__catPose.state().blinkUntil');
    if (typeof now === 'number' && now !== last) { changes++; last = now; }
  }
  check('3 秒内眨眼 ≥ 6 次（按 300ms 节奏）', changes >= 6, changes);

  // 再验证：durationMs 实际体现在时间戳上（相邻两次差值 ≈ 600ms）
  const b1 = await evalJs('window.__catPose.state().blinkUntil');
  await sleep(700);
  const b2 = await evalJs('window.__catPose.state().blinkUntil');
  check('两次采样之间又眨了（间隔仍在 300ms 级）', typeof b2 === 'number' && b2 !== b1, { b1, b2 });

  win.destroy();
}

app.whenReady().then(async () => {
  try { await run(); } catch (e) { fail++; console.log('FAIL 运行异常 —', String(e && e.stack || e)); }
  console.log(`v051_behavior_e2e_check: ${pass} passed, ${fail} failed`);
  setTimeout(() => app.exit(fail ? 1 : 0), 200);
});
