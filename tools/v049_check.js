// EPIPE 防护（同其它 check 脚本）
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.5 C 级第一轮：本地控制面（C11-a）+ confirm 抬头姿态。
   三段：① 源码契约（服务白名单/鉴权/限流、主进程接线、设置页与五语）；
        ② 真起一个控制面在 27491，用 http 实测 401/200/400/429/夹紧 ms/大 body；
        ③ 离屏实渲染，调 __catPose.confirm() 量 head-shape 是否真的上抬、到时是否落回。
   用法：electron tools/v049_check.js  */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
app.disableHardwareAcceleration();
// Chromium 156（Electron 45）会把「完全在屏幕外」的窗口判为被遮挡并暂停 rAF，
// 离屏窗口里的 confirmAmt 就永远不起势。这个测试要量真实渲染，所以关掉原生遮挡计算。
// （必须在 app ready 之前设置，所以放在文件头）
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
function check(name, cond, got) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + ' — ' + JSON.stringify(got)); }
}

const PORT = 27491;

function callH(method, p, body, headers) {
  return new Promise((resolve) => {
    const data = body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({
      host: '127.0.0.1', port: PORT, path: p, method,
      headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {})
    }, (res) => {
      let s = '';
      res.on('data', (c) => { s += c; });
      res.on('end', () => resolve({ code: res.statusCode, text: s }));
    });
    req.on('error', (e) => resolve({ code: -1, text: String(e && e.code || e) }));
    if (data != null) req.write(data);
    req.end();
  });
}

function call(method, p, body, token) {
  return callH(method, p, body, token ? { 'X-MR-Token': token } : {});
}

app.whenReady().then(async () => {
  const cs = read('src/main/control-server.js');
  const mj = read('main.js');
  const def = read('src/shared/defaults.js');
  const ph = read('src/renderer/core/pet-host.js');
  const cat = read('src/renderer/adapters/cat/cat-adapter.js');
  const fel = read('src/renderer/adapters/feline/feline-adapter.js');
  const stH = read('settings.html');
  const stJ = read('settings.js');
  const i18n = read('i18n.js');
  const rc = read('tools/release_check.py');

  // ---- 一、源码契约 ----
  check('C11-1 控制面模块导出 ControlServer / makeToken', /module\.exports = \{ ControlServer/.test(cs) &&
    /makeToken/.test(cs), null);
  check('C11-2 动作白名单 7 个（含新做的 confirm），状态 5 个',
    /const ACTIONS = \['pet', 'typing', 'sleep', 'wake', 'groom', 'purr', 'confirm'\];/.test(cs) &&
    /const STATES = \['typing', 'confirm', 'groom', 'purr', 'sleep'\];/.test(cs), null);
  check('C11-3 只监听本机 127.0.0.1', /listen\(this\.port, '127\.0\.0\.1'\)/.test(cs), null);
  check('C11-4 令牌 128 位熵 + 恒定时间比较',
    /randomBytes\(16\)\.toString\('hex'\)/.test(cs) && /crypto\.timingSafeEqual/.test(cs), null);
  check('C11-5 请求体 1KB 上限 + 20 次/秒限流',
    /const MAX_BODY = 1024;/.test(cs) && /const RATE_MAX = 20;/.test(cs), null);
  check('C11-6 单次动作最长 30 秒，下限 300ms', /const MAX_MS = 30000;/.test(cs) &&
    /Math\.max\(300, Math\.min\(MAX_MS/.test(cs), null);
  check('C11-7 主进程：开关进 BOOL 白名单、端口进 NUM 白名单',
    /'controlEnabled'/.test(mj) && /controlPort: \[1024, 65535\]/.test(mj), null);
  check('C11-8 主进程：令牌 8~64 位 hex（兼容旧 8 位）',
    /controlToken: \(v\) => \(typeof v === 'string' && \/\^\[0-9a-f\]\{8,64\}\$\/i\.test\(v\)/.test(mj), null);
  check('C11-9 主进程：每次开启控制面都换新令牌',
    /if \(settings\.controlEnabled && !prev\.controlEnabled\)[\s\S]{0,90}controlToken: ''/.test(mj), null);
  check('C11-10 主进程：启动与设置变化都同步控制面', /syncControlServer\(\);/.test(mj) &&
    (mj.match(/syncControlServer\(\)/g) || []).length >= 3, null);
  check('C11-11 applyDemo 带来源标签（settings-demo / external-cmd / external-state）',
    /applyDemo\(kind, ms, source\)/.test(mj) && /'external-cmd'/.test(mj) && /'external-state'/.test(mj), null);
  check('C11-12 默认关闭、端口 27422、空令牌',
    /controlEnabled: false, controlPort: 27422, controlToken: ''/.test(def), null);
  check('C11-13 渲染层 _handleDemo 支持 groom / purr / wake / confirm',
    /p\.kind === 'groom' && typeof pose\.groom/.test(ph) && /p\.kind === 'purr'/.test(ph) &&
    /p\.kind === 'wake'/.test(ph) && /p\.kind === 'confirm'/.test(ph), null);
  check('C11-14 演示结束会复位：groom 收爪、confirm 收表情',
    /p\.kind === 'groom' && typeof cur\.stopGroom/.test(ph) && /p\.kind === 'confirm'/.test(ph), null);
  check('C11-15 猫科 confirm：变量 + 头部上抬 + 钩子 + state 暴露',
    /let confirmUntil = 0, confirmAmt = 0;/.test(cat) && /confirmAmt \* 10/.test(cat) &&
    /confirm: \(\) => \{ confirmUntil = performance\.now\(\) \+ 2600;/.test(cat) &&
    /state: \(\) => \(\{[\s\S]{0,120}confirmAmt/.test(cat), null);
  check('C11-16 猫科 confirm 期间不眨眼', /confirmAmt <= 0\.4\) doBlink\(\)/.test(cat), null);
  check('C11-17 狗/缅因 confirm 同样能抬头 + 立耳',
    /let confirmUntil = 0, confirmAmt = 0;/.test(fel) && /- confirmAmt \* 10/.test(fel) &&
    /confirm: \(\) => \{ confirmUntil = performance\.now\(\) \+ 2600;/.test(fel) &&
    /confirmAmt \* 3/.test(fel), null);
  check('C11-18 设置页：开关 + 端口 + 令牌 + 复制按钮齐全，且没挤掉相邻开关',
    /id="controlEnabled"/.test(stH) && /id="controlPort"/.test(stH) &&
    /id="controlToken"/.test(stH) && /id="copyToken"/.test(stH) && /id="gameLowFps"/.test(stH), null);
  check('C11-19 设置页：回填 + 提交 + 行显隐跟着开关',
    /\$\('controlEnabled'\)\.addEventListener\('change'/.test(stJ) &&
    /\$\('controlPort'\)\.addEventListener\('change'/.test(stJ) &&
    /\$\('controlRow'\)\.style\.display = s\.controlEnabled/.test(stJ), null);
  check('C11-20 五语文案齐全（7 个新键）', ['controlEnabled', 'controlEnabledHint', 'controlTokenLbl',
    'copyToken', 'controlTokenCopied', 'controlTokenEmpty', 'controlPort'].every((k) =>
    (i18n.match(new RegExp('^\\s{6}' + k + ': ', 'gm')) || []).length >= 5), null);
  check('C11-21 release_check 已挂 v049', /v049_check/.test(rc), null);
  check('C11-21b 控制面与设置页都不再接受/展示 ?token=',
    !/params\.get\('token'\)/.test(cs) && !/\?token=/.test(stJ), null);

  // ---- 二、真起服务，实测契约 ----
  const { ControlServer, makeToken } = require(path.join(ROOT, 'src/main/control-server.js'));
  const tok = makeToken();
  check('C11-22 makeToken 是 32 位 hex（128 位熵）', /^[0-9a-f]{32}$/.test(tok), tok);
  let lastCall = null;
  const srv = new ControlServer({
    port: PORT, token: tok,
    onAction: (name, ms, mode) => { lastCall = { name, ms, mode }; },
    getInfo: () => ({ version: '0.5.0', pet: 'cat' })
  });
  srv.start();
  await new Promise((r) => setTimeout(r, 400));
  const noTok = await call('GET', '/v1/ping', null, null);
  check('C11-23 不带令牌 401', noTok.code === 401 && /unauthorized/.test(noTok.text), noTok);
  const queryTok = await call('GET', '/v1/ping?token=' + tok, null, null);
  check('C11-23b 只带 ?token= 一律 401（令牌不许走 URL）',
    queryTok.code === 401 && /unauthorized/.test(queryTok.text), queryTok);
  const bearer = await callH('GET', '/v1/ping', null, { 'Authorization': 'Bearer ' + tok });
  check('C11-23c Authorization: Bearer 也能过', bearer.code === 200, bearer.code);
  const ping = await call('GET', '/v1/ping', null, tok);
  let pingObj = {};
  try { pingObj = JSON.parse(ping.text); } catch (_) {}
  check('C11-24 带令牌 ping 返回 7 个动作 + maxMs 30000',
    ping.code === 200 && pingObj.actions && pingObj.actions.length === 7 &&
    pingObj.actions.includes('confirm') && pingObj.maxMs === 30000, pingObj);
  const badAction = await call('POST', '/v1/cmd', { action: 'hack' }, tok);
  check('C11-25 白名单外动作 400', badAction.code === 400 && /unknown_action/.test(badAction.text), badAction);
  const bigMs = await call('POST', '/v1/cmd', { action: 'confirm', ms: 999999 }, tok);
  check('C11-26 超长 ms 夹到 30000', bigMs.code === 200 && JSON.parse(bigMs.text).ms === 30000, bigMs.text);
  const tinyMs = await call('POST', '/v1/cmd', { action: 'pet', ms: 1 }, tok);
  check('C11-27 过短 ms 抬到 300', tinyMs.code === 200 && JSON.parse(tinyMs.text).ms === 300, tinyMs.text);
  const stateOk = await call('POST', '/v1/state', { state: 'Typing', ttlMs: 5000 }, tok);
  check('C11-28 状态大小写不敏感并标成 state 来源',
    stateOk.code === 200 && lastCall && lastCall.name === 'typing' &&
    lastCall.mode === 'state' && lastCall.ms === 5000, { stateOk: stateOk.text, lastCall });
  const badState = await call('POST', '/v1/state', { state: 'flying' }, tok);
  check('C11-29 白名单外状态 400', badState.code === 400 && /unknown_state/.test(badState.text), badState);
  const nf = await call('GET', '/v1/whatever', null, tok);
  check('C11-30 未知路径 404', nf.code === 404 && /not_found/.test(nf.text), nf);
  const bigBody = await call('POST', '/v1/cmd', { action: 'pet', pad: 'x'.repeat(3000) }, tok);
  check('C11-31 超过 1KB 的请求体明确回 413 payload_too_large',
    bigBody.code === 413 && /payload_too_large/.test(bigBody.text), bigBody);
  let saw429 = false;
  for (let i = 0; i < 26; i++) {
    const r = await call('GET', '/v1/ping', null, tok);
    if (r.code === 429) { saw429 = true; break; }
  }
  check('C11-32 一秒内超 20 次会被限流 429', saw429, null);
  srv.stop();
  await new Promise((r) => setTimeout(r, 200));

  // ---- 三、离屏实渲染：confirm 真的抬头（遮挡计算已在文件头关掉） ----
  const win = new BrowserWindow({
    x: -2400, y: 0, width: 380, height: 500, show: true, transparent: true,
    hasShadow: false, skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  await win.loadFile(path.join(ROOT, 'index.html'));
  await new Promise((r) => setTimeout(r, 900));
  const probe = () => win.webContents.executeJavaScript(`(() => {
    const p = window.__catPose || {};
    const h = document.getElementById('head-shape');
    const m = (h && h.getAttribute('transform') || '').match(/translate\\(([-\\d.]+) ([-\\d.]+)\\)/);
    return JSON.stringify({ amt: p.state ? p.state().confirmAmt : null,
      hasConfirm: typeof p.confirm === 'function',
      dy: m ? Number(m[2]) : null });
  })()`);
  const before = JSON.parse(await probe());
  await win.webContents.executeJavaScript('window.__catPose && window.__catPose.confirm()');
  await new Promise((r) => setTimeout(r, 900));
  const during = JSON.parse(await probe());
  check('C11-33 有 __catPose.confirm 钩子', before.hasConfirm === true, before);
  check('C11-34 触发后 confirmAmt 起势 (>0.5)', during.amt > 0.5, { before: before.amt, during: during.amt });
  check('C11-35 头部真的上抬（head-shape 的 translate y 变小 5px 以上）',
    during.dy != null && before.dy != null && (before.dy - during.dy) >= 5,
    { before: before.dy, during: during.dy });
  await new Promise((r) => setTimeout(r, 2600));
  const after = JSON.parse(await probe());
  check('C11-36 2.6 秒后自己落回 (<0.35)', after.amt < 0.35, { during: during.amt, after: after.amt });
  win.destroy();

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  app.exit(fail ? 1 : 0);
});
