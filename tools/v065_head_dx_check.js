// EPIPE 防护（与其它回归脚本一致）：管道被关掉时不要顶出 JS 错误弹窗
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6.4 稳定性修复 Batch 2：狗狗头部水平位移 shake.headDx 接进通用 Adapter
   用法: electron tools/v065_head_dx_check.js
   ---- 判定口径 ----
   全部读真实 DOM：{p}-head 的第一个 translate 是头在 rig 局部坐标里的 x，
   {p}-rig 的第一个 translate 是身体 x。采样放在页面内 requestAnimationFrame（约 16.7ms），
   避免跨进程 IPC 抖动和 10Hz 波形下的采样混叠。
     · 甩毛中：头 x 应自己摆动（0.8×bodyDx 的幅度），且与身体同向（零滞后相关高）
     · 采样条件：窗口必须真的跑在目标 60fps 上（dt 12~22ms、样本 ≥20）。不达标先重采一次，
       仍不达标记 H0 失败，且 H2/H3 不按通过计算——避免把混叠数据当成有效结论
     · 甩毛后：头 x 精确回到 0.00，不留残差
     · 摸头/睡眠期间触发甩毛：头 x 必须保持 0（共通层拦掉）
     · 猫没有 def.shake，ZERO_SHAKE.headDx 必须是 0，绝不能被带出位移 */
const { app, BrowserWindow } = require('electron');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 220) : ''}`);
};

const DOGS = ['shiba', 'husky', 'golden', 'samoyed', 'bordercollie', 'australian', 'germanshepherd', 'rural', 'poodle', 'bichon'];
const CN = {
  shiba: '柴犬', husky: '哈士奇', golden: '金毛', samoyed: '萨摩耶', bordercollie: '边牧',
  australian: '澳牧', germanshepherd: '德牧', rural: '田园犬', poodle: '贵宾', bichon: '比熊'
};

const mkManifest = (id, adapter) => ({
  manifestVersion: 1, id: 'official.' + id + '.default', name: { 'zh-CN': id },
  version: '1.0.0', author: 't',
  runtime: { adapter, minVersion: '0.3.0' }, appearance: { type: 'svg' },
  animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
});

// "translate(1.23 4.5) translate(340 196) rotate(0) ..." → 第一个 translate 的 x/y
const parseFirstT = (tf) => {
  const m = /translate\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/.exec(tf || '');
  return m ? { x: +m[1], y: +m[2] } : null;
};

process.env.TEST_MANIFEST = JSON.stringify(mkManifest('cat', 'cat'));
// v0.6.4 CAT 复跑：去掉了原来的 app.disableHardwareAcceleration()。
// 软件栅格下萨摩耶/比熊这两只白毛大头（whiteEdge 大模糊区）单帧要 35~45ms，
// 锁 60fps 也追不上，H0 每次都报环境异常，套件在稍忙的机器上永远跑不绿。
// 开着 GPU 时 10 只狗都稳定 16.7~17.2ms；若某台机器 GPU 不可用，H0 会如实报异常 —— 闸门语义不变。

app.whenReady().then(async () => {
  // 离屏 + setFrameRate(60)：甩毛是 10.5Hz，普通可见窗口在本机软件栅格下只有约 24fps，
  // 2.3 帧/周期会采样混叠，让"头/身同向"的零滞后相关在 0.44~0.91 之间乱跳。离屏锁 60fps 后
  // 5.7 帧/周期，相关值稳定可断言。
  const win = new BrowserWindow({
    x: -2400, y: 0, width: 380, height: 570, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: { preload: path.join(__dirname, 'glint_stub.js'), contextIsolation: true,
      nodeIntegration: false, backgroundThrottling: false, offscreen: true }
  });
  win.webContents.setFrameRate(60);
  win.webContents.on('console-message', (...args) => {
    const msg = args.find((a) => typeof a === 'string' && a.length > 0 && !/^file:|^http|Security Warning/.test(a));
    if (msg && /error|失败|Cannot/.test(msg)) console.log('[renderer]', String(msg).slice(0, 200));
  });
  await win.loadFile(path.join(ROOT, 'index.html'));
  await new Promise((r) => setTimeout(r, 1600));

  const js = (code) => win.webContents.executeJavaScript(code)
    .catch((e) => { console.log('SCRIPT-ERROR:', String((e && e.message) || e).slice(0, 240)); return null; });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const mount = async (id, adapter) => {
    await js(`(async () => { await window.__mrrHost.mount(${JSON.stringify(mkManifest(id, adapter || id))}); })()`);
    await wait(700);
  };
  const clearState = () => js(`(() => { document.body.classList.remove('petting', 'sleeping'); return 1; })()`);
  const headTf = (p) => js(`document.getElementById('${p}-head') ? document.getElementById('${p}-head').getAttribute('transform') : null`);
  const headX = (p) => js(`(() => { const el = document.getElementById('${p}-head');
    if (!el) return null; const m = /translate\\(\\s*(-?[\\d.]+)/.exec(el.getAttribute('transform') || '');
    return m ? +m[1] : null; })()`);

  const startSampler = (p) => js(`(() => {
    const num = (el) => { const m = /translate\\(\\s*(-?[\\d.]+)\\s+(-?[\\d.]+)\\s*\\)/.exec((el && el.getAttribute('transform')) || '');
      return m ? +m[1] : null; };
    window.__hdx = []; window.__hdxStop = false;
    const h = document.getElementById('${p}-head'), r = document.getElementById('${p}-rig');
    const tick = () => { if (window.__hdxStop) return;
      window.__hdx.push([performance.now(), num(h), num(r)]); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    return 1;
  })()`);
  const stopSampler = async () => {
    await js('window.__hdxStop = true;');
    return (await js('window.__hdx')) || [];
  };

  const stats = (rows) => {
    const rs = rows.filter((r) => typeof r[1] === 'number' && typeof r[2] === 'number');
    const h = rs.map((r) => r[1]), b = rs.map((r) => r[2]);
    const mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);
    const hm = mean(h), bm = mean(b);
    let sab = 0, sa = 0, sb = 0;
    for (let i = 0; i < h.length; i++) { const da = h[i] - hm, db = b[i] - bm; sab += da * db; sa += da * da; sb += db * db; }
    const corr0 = sa > 0 && sb > 0 ? sab / Math.sqrt(sa * sb) : 0;
    const span = h.length ? Math.max(...h) - Math.min(...h) : 0;
    const peak = h.length ? Math.max(...h.map(Math.abs)) : 0;
    const dt = rs.length > 1 ? (rs[rs.length - 1][0] - rs[0][0]) / (rs.length - 1) : 0;
    return { n: rs.length, dt, span, peak, corr0 };
  };

  // ---------- 十只狗：头部水平位移的幅值 / 同向 / 幅度上限 / 归零 ----------
  const measure = async (id) => {
    await startSampler(id);
    await js(`window.__${id}Pose.shake()`);
    await wait(1150);
    const series = await stopSampler();
    const st = stats(series);
    await wait(1100);
    return { st, after: parseFirstT(await headTf(id)) };
  };

  for (const id of DOGS) {
    // 先把可能残留的开心/睡眠/悬停态清干净：petAmt 还在衰减时读基准会读到非零 x
    await js(`(() => { const p = window.__${id}Pose; if (p) { p.happy(false); p.wake(); } return 1; })()`);
    await clearState();
    await mount(id);
    await js(`window.__${id}Pose.happy(false)`);
    await clearState();
    await wait(500);
    const base = parseFirstT(await headTf(id));
    check(`H1[${CN[id]}] 静止时头部位移为 0（基准位）`,
      !!base && Math.abs(base.x) < 0.01, base && ('x=' + base.x));

    let { st, after } = await measure(id);
    // 采样间隔也要达标：只有帧数够、但实际没跑在 60fps 上的数据不能拿来算相关性。
    // 该窗口掉帧就重采一次；仍不达标由 H0 报"测试环境异常"，不算通过。
    const dtOk = (s) => s.dt >= 12 && s.dt <= 22 && s.n >= 20;
    if (!dtOk(st)) {
      await wait(400);
      ({ st, after } = await measure(id));
    }
    const sampleOk = dtOk(st);

    check(`H0[${CN[id]}] 采样条件达标（目标 60fps：dt 12~22ms、≥20 帧）`,
      sampleOk, `n=${st.n} dt=${st.dt.toFixed(1)}ms`);
    check(`H2[${CN[id]}] 甩毛中头部有横向摆动（幅值 3~14px，采样 ≥20 帧）`,
      sampleOk && st.span >= 3.0 && st.span <= 14.0,
      `n=${st.n} span=${st.span.toFixed(2)} dt=${st.dt.toFixed(1)}ms`);
    check(`H3[${CN[id]}] 头部与身体同向运动（零滞后相关 > 0.5）`,
      sampleOk && st.corr0 > 0.5, 'corr=' + st.corr0.toFixed(3) + ` n=${st.n} dt=${st.dt.toFixed(1)}ms`);
    check(`H4[${CN[id]}] 头部位移幅度受控（单边 ≤ 7.5px，0.8×bodyDx 量级）`,
      st.peak <= 7.5, 'peak=' + st.peak.toFixed(2));
    check(`H5[${CN[id]}] 甩毛结束头部精确回到 0`,
      !!after && after.x === 0 && !!base && after.x === base.x, after && ('x=' + after.x));

    // 摸头：甩毛触发后应被 happy 打断，增量 300ms 内归零（不是硬切）
    await js(`window.__${id}Pose.happy(true)`);
    await wait(250);
    await js(`window.__${id}Pose.shake()`);
    await wait(400);
    const happyX = await headX(id);
    const happyState = await js(`window.__${id}Pose.shakeState()`);
    await js(`window.__${id}Pose.happy(false)`);
    await wait(400);
    check(`H6[${CN[id]}] 摸头期间触发甩毛被拦下（增量归零、状态不在 active）`,
      Math.abs(happyX) < 0.3 && happyState !== 'active',
      `x=${happyX} state=${happyState}`);

    // 睡眠：不调调试钩子（钩子会先唤醒），静置看有没有自己甩起来 + 头部不能有横向漂移
    await js(`window.__${id}Pose.sleep()`);
    await wait(600);
    const sleepX = await headX(id);
    const sleepState = await js(`window.__${id}Pose.shakeState()`);
    const sleepingClass = await js(`document.body.classList.contains('sleeping')`);
    await js(`window.__${id}Pose.wake()`);
    await clearState();
    await wait(250);
    check(`H7[${CN[id]}] 睡眠中不触发甩毛、头部无横向位移`,
      Math.abs(sleepX) < 0.05 && sleepState === 'idle' && sleepingClass === true,
      `x=${sleepX} state=${sleepState} sleeping=${sleepingClass}`);
  }

  // ---------- 共通层：打字 / 睡眠 / 摸头态下，甩毛增量必须衰减到 0 ----------
  const guardOut = await js(`(() => {
    const run = (ctx) => {
      const b = window.MRRDogCommon.create({ shake: { durMs: 900, minGapMs: 1e9, maxGapMs: 1e9 } });
      b.trigger(0);
      let out = null;
      for (let t = 16; t <= 500; t += 16) out = b.update(16, t, ctx);
      b.destroy();
      return out;
    };
    return { typing: run({ typing: true, petAmt: 0 }), sleeping: run({ sleeping: true, petAmt: 0 }),
             happy: run({ happy: true, petAmt: 0 }) };
  })()`);
  check('H8: 共通层在打字/睡眠/摸头态下甩毛增量归零（headDx / headRot / bodyDx 均为 0）',
    !!guardOut && ['typing', 'sleeping', 'happy'].every((k) => guardOut[k]
      && guardOut[k].headDx === 0 && guardOut[k].headRot === 0 && guardOut[k].bodyDx === 0),
    JSON.stringify(guardOut));

  // ---------- 猫：没有 def.shake，ZERO_SHAKE.headDx 必须为 0 ----------
  await clearState();
  await mount('sphynx');
  const catBase = await headX('sp');
  await js(`window.__sphynxPose.shake()`);
  let catPeak = 0;
  for (let i = 0; i < 10; i++) {
    await wait(60);
    const v = await headX('sp');
    if (typeof v === 'number') catPeak = Math.max(catPeak, Math.abs(v));
  }
  check('H9: 无甩毛配置的猫咪（挂载 sphynx），头部水平位移恒为 0（ZERO_SHAKE 无 headDx 残留）',
    Math.abs(catBase) < 0.01 && catPeak < 0.05, `base=${catBase} peak=${catPeak}`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n共 ${results.length} 项，通过 ${results.length - failed.length}，失败 ${failed.length}` +
    (failed.length ? '：' + failed.map((f) => f.name).join(' / ') : ''));
  app.exit(failed.length ? 1 : 0);
});
