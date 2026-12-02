// EPIPE 防护：输出管道被关掉时 console.log 会抛 EPIPE，把主进程错误弹窗顶出来；
// 测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.5.1 第二批第 5 条回归：长跑 / 泄漏。
   起真主进程（隔离配置目录，不碰真实 desktop-cat 设置），在设定时长内持续：
   · 每 150ms 改一次设置（写盘 + 副作用 + 撤销栈）
   · 每 10 次触发一个姿态/行为
   · 每 20 次打一次控制面（HTTP 连接反复开关）
   · 每 5 秒采样 RSS / heap / 外存 / 活动句柄 / 窗口数
   跑完断言：窗口数不变、句柄不涨、内存增长有界、控制面请求全 200、error.log 无新增 policy 行。
   用法：electron tools/v051_soak_check.js      时长默认 180 秒，可用环境变量 MR_SOAK_SECONDS 调。 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');

let pass = 0, fail = 0;
function check(name, cond, got) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + ' — ' + JSON.stringify(got)); }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const MB = (n) => +(n / 1048576).toFixed(1);

const SECONDS = Math.max(60, Number(process.env.MR_SOAK_SECONDS || 180));
const WARMUP = 20;               // 前 20 秒算预热，不进基线
const CTL_PORT = 27499;

process.argv.push('--settings');
require('../main.js');

// 隔离校验：必须在临时应用数据目录跑（脚本模式 app 名是 Electron，userData 落在 %APPDATA%\Electron，
// 与真实应用的 desktop-cat 目录分开）。两者都不满足就拒绝启动，绝不碰真实配置。
const APPDATA = String(process.env.APPDATA || '');
if (!/mr-undo-test/i.test(APPDATA) && !/Electron/.test(APPDATA)) {
  console.log('FAIL 没指到临时目录，拒绝跑');
  process.exit(2);
}

function handlesCount() {
  try {
    const hs = process._getActiveHandles ? process._getActiveHandles() : [];
    return hs.length;
  } catch (_) { return -1; }
}

function post(port, token, body) {
  return new Promise((resolve) => {
    const req = http.request({
      host: '127.0.0.1', port, path: '/v1/cmd', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'X-MR-Token': token }
    }, (res) => {
      let s = '';
      res.on('data', (c) => { s += c; });
      res.on('end', () => resolve({ code: res.statusCode, text: s }));
    });
    req.on('error', (e) => resolve({ code: -1, text: String(e && e.message || e) }));
    req.end(body);
  });
}

app.whenReady().then(async () => {
  await wait(2500);
  const wins = BrowserWindow.getAllWindows();
  const sw = wins.find((w) => String(w.webContents.getURL()).includes('settings.html'));
  if (!sw) { console.log('FAIL 设置窗没起来'); process.exit(3); }
  const js = (code) => sw.webContents.executeJavaScript(code, true);
  const errLog = path.join(app.getPath('userData'), 'error.log');
  const errBefore = fs.existsSync(errLog) ? fs.readFileSync(errLog, 'utf8').split('\n').length : 0;

  // 打开控制面（端口固定，测试用令牌我们自己写进去，不依赖随机生成）
  const TKN = 'a'.repeat(32);
  await js(`window.cat.applySettings({ controlEnabled: true, controlPort: ${CTL_PORT} })`);
  await js(`window.cat.applySettings({ controlToken: '${TKN}' })`);

  const kinds = ['pet', 'typing', 'sleep', 'wake', 'groom', 'purr', 'confirm'];
  let baseline = null, peakRss = 0, peakHeap = 0, peakExt = 0, peakHandles = 0;
  let ctlOk = 0, ctlBad = 0;
  const start = Date.now();
  let tick = 0;
  console.log(`soak 开始：${SECONDS}s，控制面 :${CTL_PORT}`);

  while ((Date.now() - start) / 1000 < SECONDS) {
    tick += 1;
    const op = 85 + (tick % 15);
    try { await js(`window.cat.applySettings({ opacity: ${op} })`); } catch (_) { /* 单次失败不中断长跑 */ }
    if (tick % 10 === 0) {
      try { await js(`window.cat.demoBehavior('${kinds[(tick / 10) % kinds.length]}')`); } catch (_) { /* ignore */ }
    }
    if (tick % 20 === 0) {
      const r = await post(CTL_PORT, TKN, '{"action":"confirm","ms":600}');
      if (r.code === 200) ctlOk += 1;
      else {
        ctlBad += 1;
        if (ctlBad <= 3) console.log('[soak] control 请求失败: ' + r.code + ' ' + String(r.text).slice(0, 120));
      }
    }
    if (tick % 34 === 0) {
      const m = process.memoryUsage();
      const elapsed = (Date.now() - start) / 1000;
      if (elapsed < WARMUP) continue;
      if (!baseline) baseline = m;
      peakRss = Math.max(peakRss, m.rss - baseline.rss);
      peakHeap = Math.max(peakHeap, m.heapUsed - baseline.heapUsed);
      peakExt = Math.max(peakExt, m.external - baseline.external);
      peakHandles = Math.max(peakHandles, handlesCount());
    }
    await wait(150);
  }

  const m = process.memoryUsage();
  const winNow = BrowserWindow.getAllWindows().length;
  const errAfter = fs.existsSync(errLog) ? fs.readFileSync(errLog, 'utf8') : '';
  const newPolicy = (errAfter.match(/policy:/g) || []).length;
  const grewRss = baseline ? m.rss - baseline.rss : 0;

  check('窗口数稳定（宠物 + 设置 = 2）', winNow === 2, winNow);
  check('RSS 增长有界（< 80 MB）', grewRss < 80 * 1048576, { vsBaselineMB: MB(grewRss), peakMB: MB(peakRss) });
  check('heapUsed 增长有界（< 40 MB）', peakHeap < 40 * 1048576, MB(peakHeap));
  check('external 增长有界（< 40 MB）', peakExt < 40 * 1048576, MB(peakExt));
  check('活动句柄不累积（< 80）', peakHandles < 80, peakHandles);
  check('控制面请求全部 200', ctlBad === 0 && ctlOk > 5, { ok: ctlOk, bad: ctlBad });
  check('error.log 没有出现崩溃分级（policy）记录', newPolicy === 0, newPolicy);
  console.log(`soak 汇总：${Math.round((Date.now() - start) / 1000)}s · ticks=${tick} · ctl=${ctlOk}/${ctlBad} · ` +
    `rssPeak=${MB(peakRss)}MB heapPeak=${MB(peakHeap)}MB extPeak=${MB(peakExt)}MB handles=${peakHandles}`);

  // 清掉本次长跑写出来的临时配置
  try { fs.unlinkSync(path.join(app.getPath('userData'), 'cat-settings.json')); } catch (_) { /* 已不在 */ }
  console.log(`v051_soak_check: ${pass} passed, ${fail} failed`);
  app.exit(fail ? 1 : 0);
});

