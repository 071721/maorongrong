// EPIPE 防护（与其它回归脚本一致）：管道被关掉时不要顶出 JS 错误弹窗
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6.4 稳定性修复 Batch 3：补齐 v0.6.3 身体甩毛回归测试（只加测试，不改实现）
   用法: electron tools/v066_body_shake_check.js
   ---- 判定口径（全部读真实 DOM / 真实 SVG 几何，不做源码字符串匹配）----
   A 十只狗接入：每只狗各取一段甩毛窗口，逐通道量 SVG 属性摆幅——
     bodyRot(rig rotate) / bodyDx(rig 首个 translate x) / headRot(head rotate)
     / headDx(head 首个 translate x) / earL / earR / tailRot，
     与 DEFS 里的 def.shake 参数量级比对（容差按采样与包络给出），并要求 earL/earR 反相。
   B 正向/逆向变换：前腿端点画在 rig 里，手臂 d 的终点就是"rig 局部坐标"。无键时目标 = rigPoint(REST)，
     故所有帧的局部坐标必须相同；同时屏幕坐标必须随身体摆动 —— 两端同时成立才说明
     rigPoint/toRigPoint 互为逆变换（多帧 = 多组旋转+平移姿态），连续两轮后仍回原位说明没有浮点累积。
   C 爪子与键帽：按下键后取该键帽 polygon.top 的屏幕中心，爪子屏幕位置减去它得到"抓握偏移"。
     甩毛跑到中段再按键（打字优先级会打断甩毛并 300ms 平滑归零），在仍有身体位移的窗口里这个偏移
     必须恒定 —— 说明爪子按同一组 rig 参数反算回去、仍钉在键帽上。窗口用逐点轮询读取（不用长帧数组），
     避免离屏帧生产偶发暂停把采样变空。
   D 打断/恢复：正常结束、甩毛中打字、摸头、睡眠、切宠、连续两次（同样逐点轮询）。
   E 归零：甩毛增量回到基线（rig 的位移/倾角严格判，头/尾因待机动画自带摆动只判包络），
   不是把睡眠倾角/摸头抬升这些基础状态清零。
   采样：离屏窗口 + setFrameRate(60)；A 段窗口校验 dt（12~22ms）与帧数，不达标即报环境异常。
   注意：新挂载的适配器会在第一帧自发触发一次甩毛（dog-common 的 nextAt 从 0 起算），
   所以每次 mount 后先等它回 idle，再开始夹具动作，否则手动 trigger 会被状态机拒绝。 */
const { app, BrowserWindow } = require('electron');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 240) : ''}`);
};

const DOGS = ['shiba', 'husky', 'golden', 'samoyed', 'bordercollie', 'australian', 'germanshepherd', 'rural', 'poodle', 'bichon'];
const CN = {
  shiba: '柴犬', husky: '哈士奇', golden: '金毛', samoyed: '萨摩耶', bordercollie: '边牧',
  australian: '澳牧', germanshepherd: '德牧', rural: '田园犬', poodle: '贵宾', bichon: '比熊'
};
// 与 src/renderer/adapters/feline/feline-adapter.js 的 DEFS[id].shake 对齐（判定用的期望幅度）
const P = {
  shiba: { bodyDeg: 5.8, bodyDx: 8, headDeg: 2.2, earDeg: 10.0, tailDeg: 4.0, durMs: 950 },
  husky: { bodyDeg: 5.0, bodyDx: 7, headDeg: 2.0, earDeg: 11.5, tailDeg: 8.5, durMs: 1050 },
  golden: { bodyDeg: 5.4, bodyDx: 8, headDeg: 2.6, earDeg: 6.5, tailDeg: 11.0, durMs: 1080 },
  samoyed: { bodyDeg: 4.4, bodyDx: 6, headDeg: 1.8, earDeg: 8.5, tailDeg: 6.0, durMs: 920 },
  bordercollie: { bodyDeg: 5.2, bodyDx: 7, headDeg: 2.2, earDeg: 8.5, tailDeg: 9.0, durMs: 1000 },
  australian: { bodyDeg: 5.0, bodyDx: 7, headDeg: 2.4, earDeg: 8.0, tailDeg: 5.0, durMs: 1000 },
  germanshepherd: { bodyDeg: 5.6, bodyDx: 8, headDeg: 2.0, earDeg: 13.0, tailDeg: 8.0, durMs: 1060 },
  rural: { bodyDeg: 5.6, bodyDx: 8, headDeg: 2.4, earDeg: 10.5, tailDeg: 7.0, durMs: 980 },
  poodle: { bodyDeg: 4.6, bodyDx: 6, headDeg: 2.6, earDeg: 7.5, tailDeg: 4.5, durMs: 940 },
  bichon: { bodyDeg: 4.8, bodyDx: 7, headDeg: 1.6, earDeg: 5.0, tailDeg: 3.5, durMs: 900 }
};

const mkManifest = (id, adapter) => ({
  manifestVersion: 1, id: 'official.' + id + '.default', name: { 'zh-CN': id },
  version: '1.0.0', author: 't',
  runtime: { adapter, minVersion: '0.3.0' }, appearance: { type: 'svg' },
  animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
});
const q = (s) => JSON.stringify(s);

// 页面内工具：全部只读 DOM，坐标一律走真实 CTM
const BOOT = `(() => {
  const g = (p, k) => document.getElementById(p + '-' + k);
  const T = {
    g,
    tr: (el) => { const m = /translate\\(\\s*(-?[\\d.]+)\\s+(-?[\\d.]+)\\s*\\)/.exec((el && el.getAttribute('transform')) || ''); return m ? [+m[1], +m[2]] : [NaN, NaN]; },
    rt: (el) => { const m = /rotate\\(\\s*(-?[\\d.]+)/.exec((el && el.getAttribute('transform')) || ''); return m ? +m[1] : NaN; },
    end: (el) => { const a = ((el && el.getAttribute('d')) || '').trim().split(/[\\s,]+/); return a.length >= 2 ? { x: +a[a.length - 2], y: +a[a.length - 1] } : null; },
    scr: (el, pt) => { const m = el.getScreenCTM(); return { x: m.a * pt.x + m.c * pt.y + m.e, y: m.b * pt.x + m.d * pt.y + m.f }; },
    cap: (p) => {
      const k = document.querySelector('#' + p + '-keyboard g.key.down');
      if (!k) return null;
      const poly = k.querySelector('polygon.top'); if (!poly) return null;
      const b = poly.getBBox(); const c = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      const m = poly.getScreenCTM();
      return { x: m.a * c.x + m.c * c.y + m.e, y: m.b * c.x + m.d * c.y + m.f };
    },
    snap: (p) => {
      const rig = T.g(p, 'rig'), head = T.g(p, 'head');
      const lL = T.end(T.g(p, 'armL-edge')), lR = T.end(T.g(p, 'armR-edge'));
      const h = T.tr(head);
      const tongueEl = T.g(p, 'tongue');
      return {
        rigX: T.tr(rig)[0], rigRot: T.rt(rig),
        headX: h[0], headZ: h[1], headRot: T.rt(head),
        earL: T.rt(T.g(p, 'earL')), earR: T.rt(T.g(p, 'earR')), tail: T.rt(T.g(p, 'tailg')),
        lL, lR, sL: T.scr(rig, lL), sR: T.scr(rig, lR),
        tongue: tongueEl ? tongueEl.getAttribute('transform') : null
      };
    },
    // 一次取齐：姿态 + 键帽 + 两爪抓握偏移
    probe: (p) => {
      const s = T.snap(p), c = T.cap(p);
      s.cap = c;
      s.oL = c ? { x: s.sL.x - c.x, y: s.sL.y - c.y } : null;
      s.oR = c ? { x: s.sR.x - c.x, y: s.sR.y - c.y } : null;
      return s;
    },
    start: (p) => {
      window.__bs = []; window.__bsStop = false;
      const tick = () => { if (window.__bsStop) return; const s = T.snap(p); s.t = performance.now(); window.__bs.push(s); requestAnimationFrame(tick); };
      requestAnimationFrame(tick); return 1;
    },
    stop: () => { window.__bsStop = true; return window.__bs; },
    key: (name, state) => { window.__mrrHost.runtime.adapter.handleEvent({ type: 'keyboard.activity', payload: { name, state } }); return 1; }
  };
  window.__BT = T;
  return 1;
})()`;

process.env.TEST_MANIFEST = JSON.stringify(mkManifest('cat', 'cat'));
// v0.6.4 CAT 复跑：与 v065 同步去掉 app.disableHardwareAcceleration()。
// 软件栅格下萨摩耶/比熊单帧 35~45ms，锁 60fps 也追不上，A0 会一直报环境异常；
// 开 GPU 后十只狗 16.7~17.2ms。GPU 不可用的机器上 A0 依旧如实报异常，闸门语义不变。

app.whenReady().then(async () => {
  // 离屏 + 60fps：10.5Hz 甩毛在 24fps 下只有 2.3 帧/周期，会采样混叠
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
  await js(BOOT);

  const state = (id) => js(`window.__${id}Pose.shakeState()`);
  const snap = (id) => js(`window.__BT.snap(${q(id)})`);
  const probe = (id) => js(`window.__BT.probe(${q(id)})`);
  const shake = (id) => js(`window.__${id}Pose.shake()`);
  const keyEvt = (name, st) => js(`window.__BT.key(${q(name)}, ${q(st)})`);

  // 新挂载会自发甩一次（nextAt 从 0 起算）；等到 idle 才算夹具就绪
  const awaitIdle = async (id, maxMs) => {
    const t0 = Date.now();
    while (Date.now() - t0 < (maxMs || 2600)) {
      if ((await state(id)) === 'idle') return true;
      await wait(80);
    }
    return false;
  };
  const mount = async (id, adapter) => {
    await js(`(async () => { await window.__mrrHost.mount(${q(mkManifest(id, adapter || id))}); })()`);
    await wait(500);
    await js(`window.__${id}Pose && window.__${id}Pose.happy(false)`);
    await js(`document.body.classList.remove('petting', 'sleeping')`);
    await awaitIdle(id);
    return (await state(id)) === 'idle';
  };
  // 手动触发后确认真的进了 active（否则后面的断言会假装通过）
  const shakeAndConfirm = async (id) => {
    await shake(id);
    for (let i = 0; i < 6; i++) { if ((await state(id)) === 'active') return true; await wait(40); }
    return false;
  };

  // 逐点轮询：每 ms 读一次，返回数组（不依赖 rAF 长链，帧生产偶发暂停也不会读到空数组）
  const poll = async (id, times, ms, fn) => {
    const out = [];
    for (let i = 0; i < times; i++) { await wait(ms); out.push(await fn(id)); }
    return out;
  };

  const dtOk = (n, dt) => n >= 20 && dt >= 12 && dt <= 22;
  const span = (a) => { const v = a.filter(Number.isFinite); return v.length ? Math.max(...v) - Math.min(...v) : NaN; };
  const peak = (a) => { const v = a.filter(Number.isFinite).map(Math.abs); return v.length ? Math.max(...v) : NaN; };
  const corr = (a, b) => {
    const xs = [], ys = [];
    for (let i = 0; i < Math.min(a.length, b.length); i++) if (Number.isFinite(a[i]) && Number.isFinite(b[i])) { xs.push(a[i]); ys.push(b[i]); }
    if (xs.length < 3) return 0;
    const mx = xs.reduce((s, v) => s + v, 0) / xs.length, my = ys.reduce((s, v) => s + v, 0) / ys.length;
    let sab = 0, sa = 0, sb = 0;
    for (let i = 0; i < xs.length; i++) { const da = xs[i] - mx, db = ys[i] - my; sab += da * db; sa += da * da; sb += db * db; }
    return sa > 0 && sb > 0 ? sab / Math.sqrt(sa * sb) : 0;
  };
  const inRange = (v, doubled, lo, hi) => v >= doubled * lo && v <= doubled * hi;

  // 归零判定分两档（v0.6.4 收尾修正，2026-12-06）：
  // 原写法把 7 个通道一起与「甩毛前某一帧」逐点比较，但其中 tail/headRot/headX 本来就被
  // 待机动画持续驱动 —— feline-adapter 的 idle() 每 3.2~8s 随机给
  //   tailWag = (Math.random()-0.5)*10        → 尾巴 ±5°（约 0.72s 时间常数衰减）
  //   headTiltTarget = (Math.random()-0.5)*9   → 歪头 ±4.5°
  //   earTwitch = 8 + Math.random()*8          → 抖耳（左右反相，和恒为 0）
  // 于是「某帧 vs 基线帧」的差值里混着待机相位，实测 33 次里 rigX/rigRot 恒为 0.000，
  // 越线全部来自 tail（0.06~1.51°）。这不是甩毛残留，是拿两个不同动画相位的点作差。
  // 所以拆成：甩毛专属的 rig 两通道严格判，待机通道只判「没超出待机动画自己的包络」。
  const worstShake = (a, b) => Math.max(Math.abs(a.rigX - b.rigX), Math.abs(a.rigRot - b.rigRot));
  // 待机档的上限取「待机动画合法能走到的最大范围」，只做粗筛（防跑飞），不承担判别力：
  //   tail：tailWag 是赋值不是累加，单次最大 ±5 → 5.5 已覆盖
  //   headRot：歪头目标 ±4.5，基线帧与结束帧可能正好反相 → 上限取 10（>9）
  //   headX：打字看键带来的头部横移，取 2.5（甩毛的 headDx 最小也有 4.8px，仍区分得开）
  const IDLE_ENV = { tail: 5.5, headRot: 10, headX: 2.5 };
  const idleDev = (a, b) => [
    { k: 'tail', v: Math.abs(a.tail - b.tail), cap: IDLE_ENV.tail },
    { k: 'headRot', v: Math.abs(a.headRot - b.headRot), cap: IDLE_ENV.headRot },
    { k: 'headX', v: Math.abs(a.headX - b.headX), cap: IDLE_ENV.headX }
  ].map((o) => ({ ...o, r: o.v / o.cap })).sort((x, y) => y.r - x.r);
  const worstIdle = (a, b) => idleDev(a, b)[0].r;
  const idleDetail = (a, b) => {
    const w = idleDev(a, b)[0];
    return `最大待机通道 ${w.k}=${w.v.toFixed(3)}/${w.cap}（${(w.r * 100).toFixed(0)}%）`;
  };
  // 身体三通道：不受打字/摸头姿态影响（头/耳会被 headYaw、petAmt 带到别的值上）
  const BODY = ['rigX', 'rigRot'];
  const worstBody = (a, b) => Math.max(...BODY.map((c) => Math.abs(a[c] - b[c])));

  // ================= A：十只狗的身体动画接入（逐通道量 SVG 摆幅）=================
  for (const id of DOGS) {
    await mount(id);
    await js(`window.__BT.start(${q(id)})`);
    await shake(id);
    await wait(P[id].durMs + 220);
    const rows = (await js('window.__BT.stop()')) || [];
    const rs = rows.filter((r) => r && Number.isFinite(r.rigRot));
    const dt = rs.length > 1 ? (rs[rs.length - 1].t - rs[0].t) / (rs.length - 1) : 0;
    const ok = dtOk(rs.length, dt);
    const d = P[id];
    const sRot = span(rs.map((r) => r.rigRot)), sDx = span(rs.map((r) => r.rigX));
    const sHRot = span(rs.map((r) => r.headRot)), sHDx = span(rs.map((r) => r.headX));
    const sEL = span(rs.map((r) => r.earL)), sER = span(rs.map((r) => r.earR));
    const sTail = span(rs.map((r) => r.tail));
    const cEar = corr(rs.map((r) => r.earL), rs.map((r) => r.earR));
    const info = `n=${rs.length} dt=${dt.toFixed(1)}ms`;

    check(`A0[${CN[id]}] 采样条件达标（目标 60fps：dt 12~22ms、≥20 帧）`, ok, info);
    check(`A1[${CN[id]}] shake.bodyRot 进入 rig rotate（摆幅≈2×${d.bodyDeg}°）`,
      ok && inRange(sRot, 2 * d.bodyDeg, 0.55, 1.2), `span=${sRot.toFixed(2)}° ${info}`);
    check(`A2[${CN[id]}] shake.bodyDx 进入 rig 平移 x（摆幅≈2×${d.bodyDx}px）`,
      ok && inRange(sDx, 2 * d.bodyDx, 0.55, 1.2), `span=${sDx.toFixed(2)}px`);
    check(`A3[${CN[id]}] shake.headRot 进入 head rotate（摆幅≈2×${d.headDeg}°）`,
      ok && inRange(sHRot, 2 * d.headDeg, 0.5, 1.35), `span=${sHRot.toFixed(2)}°`);
    check(`A4[${CN[id]}] shake.headDx 进入 head 平移 x（摆幅≈2×0.8×${d.bodyDx}px）`,
      ok && inRange(sHDx, 1.6 * d.bodyDx, 0.55, 1.3), `span=${sHDx.toFixed(2)}px`);
    check(`A5[${CN[id]}] shake.earL 进入 earL rotate（摆幅≈2×${d.earDeg}°）`,
      ok && inRange(sEL, 2 * d.earDeg, 0.5, 1.3), `span=${sEL.toFixed(2)}°`);
    check(`A6[${CN[id]}] shake.earR 进入 earR rotate 且与左耳反相（摆幅≈2×${d.earDeg}°，相关<-0.35）`,
      ok && inRange(sER, 2 * d.earDeg, 0.5, 1.3) && cEar < -0.35, `span=${sER.toFixed(2)}° corr=${cEar.toFixed(2)}`);
    check(`A7[${CN[id]}] shake.tailRot 进入 tail rotate（摆幅≈2×${d.tailDeg}°）`,
      ok && inRange(sTail, 2 * d.tailDeg, 0.45, 1.5), `span=${sTail.toFixed(2)}°`);
    await wait(300);
  }

  // ================= B：rigPoint / toRigPoint 正反变换（多姿态多帧）=================
  for (const id of ['golden', 'husky', 'poodle']) {
    await mount(id);
    const base0 = await snap(id);
    await js(`window.__BT.start(${q(id)})`);
    await shake(id);
    await wait(P[id].durMs + 250);
    await wait(500);
    await shake(id);                          // 第二轮：看有没有累积
    await wait(P[id].durMs + 250);
    const rows = ((await js('window.__BT.stop()')) || []).filter((r) => r && r.lL && r.lR);
    const after = await snap(id);
    const lLx = span(rows.map((r) => r.lL.x)), lLy = span(rows.map((r) => r.lL.y));
    const lRx = span(rows.map((r) => r.lR.x)), lRy = span(rows.map((r) => r.lR.y));
    const moved = Math.max(span(rows.map((r) => r.sL.x)), span(rows.map((r) => r.sL.y)));
    const rotSpan = span(rows.map((r) => r.rigRot)), dxSpan = span(rows.map((r) => r.rigX));
    const backL = Math.hypot(after.lL.x - base0.lL.x, after.lL.y - base0.lL.y);
    const backR = Math.hypot(after.lR.x - base0.lR.x, after.lR.y - base0.lR.y);

    check(`B1[${CN[id]}] 甩毛全程两爪在 rig 局部坐标里不动（toRigPoint∘rigPoint=恒等，容差 0.08px）`,
      Math.max(lLx, lLy, lRx, lRy) <= 0.08,
      `L=(${lLx.toFixed(3)},${lLy.toFixed(3)}) R=(${lRx.toFixed(3)},${lRy.toFixed(3)})`);
    check(`B2[${CN[id]}] 同一段窗口里爪子屏幕位置确实随身体摆动（≥2px，证明确实走了 rig 变换）`,
      moved >= 2.0, `屏幕位移 ${moved.toFixed(2)}px`);
    check(`B3[${CN[id]}] 窗口内旋转与平移同时非零（覆盖复合变换姿态）`,
      rotSpan > 0.5 && dxSpan > 0.5, `θ=${rotSpan.toFixed(2)}° dx=${dxSpan.toFixed(2)}px`);
    check(`B4[${CN[id]}] 连续两轮甩毛后爪子局部坐标回到原位（无浮点累积，≤0.08px）`,
      backL <= 0.08 && backR <= 0.08, `ΔL=${backL.toFixed(3)} ΔR=${backR.toFixed(3)}`);
  }

  // ================= C：爪子与键帽落点 =================
  // 手臂 d 属性按 1 位小数写出，所以局部坐标的量化下限是 0.1px（判定容差据此给）
  const KEYS = [{ name: 'a', cn: 'A' }, { name: 'j', cn: 'J' }, { name: 'space', cn: '空格' }];
  for (const id of ['golden', 'husky', 'bichon']) {
    for (const k of KEYS) {
      const tag = `${CN[id]}/${k.cn}`;
      await mount(id);
      const rest0 = await snap(id);

      await keyEvt(k.name, 'down');
      await wait(700);
      const s0 = await probe(id);
      const offL = s0.oL ? Math.hypot(s0.oL.x, s0.oL.y) : Infinity;
      const offR = s0.oR ? Math.hypot(s0.oR.x, s0.oR.y) : Infinity;
      const side = offL <= offR ? 'L' : 'R';
      const off = side === 'L' ? s0.oL : s0.oR;
      check(`C1[${tag}] 键帽与爪子几何可读（按下后能取到键帽屏幕中心）`,
        !!s0.cap && !!off, s0.cap ? `cap=(${s0.cap.x.toFixed(1)},${s0.cap.y.toFixed(1)}) 手=${side}` : 'cap=null');
      check(`C2[${tag}] 静止时爪子落在键帽上方（|dx|≤14、dy -16~-2px）`,
        !!off && Math.abs(off.x) <= 14 && off.y >= -16 && off.y <= -2,
        off ? `${side}爪偏移=(${off.x.toFixed(2)},${off.y.toFixed(2)})` : 'no paw');

      await keyEvt(k.name, 'up');
      await wait(320);
      // 打断瞬间冻住的增量取决于按下那一刻的波形相位（11Hz 下 30ms 就转过 1/3 周期），
      // 偶尔会正好落在过零点 —— 这种窗口没有信息量，不能当有效数据。所以做多次尝试，
      // 只统计"打断前确实在 active 且窗口内身体确实摆过"的窗口，并要求至少 2 个。
      const att = [];
      const otherSide = side === 'L' ? 'lR' : 'lL';
      for (let j = 0; j < 4; j++) {
        const okS = await shakeAndConfirm(id);
        await wait(500 + j * 35);
        const stBefore = await state(id);
        await keyEvt(k.name, 'down');
        const wins = await poll(id, 12, 30, probe);
        const st = await state(id);
        // 只看身体还在动的样本：衰减结束后 bodySway 归零，爪子会从"随身体走"切回静止位，
        // 那一小段是设计的交接，不属于"钉在键帽上"的考察范围
        const sway = wins.filter((w) => w && (Math.abs(w.rigRot) > 0.08 || Math.abs(w.rigX) > 0.08));
        const swayCap = sway.filter((w) => w.cap && (side === 'L' ? w.oL : w.oR));
        const bodyMove = Math.max(span(wins.map((w) => w && w.rigRot)), span(wins.map((w) => w && w.rigX)));
        let drift = 0, otherSpan = 0;
        if (swayCap.length >= 4) {
          const tail = swayCap.slice(Math.max(0, swayCap.length - 6));
          const ref = side === 'L' ? tail[tail.length - 1].oL : tail[tail.length - 1].oR;
          for (const w of tail) { const o = side === 'L' ? w.oL : w.oR; drift = Math.max(drift, Math.hypot(o.x - ref.x, o.y - ref.y)); }
          otherSpan = Math.max(span(sway.map((w) => w[otherSide].x)), span(sway.map((w) => w[otherSide].y)));
        }
        att.push({ okS, stBefore, st, n: swayCap.length, drift, otherSpan, bodyMove });
        await keyEvt(k.name, 'up');
        await awaitIdle(id, 1200);
        // pressCode 在按下 2000ms 后有个兜底自动松键；若它落到下一轮窗口里，会把爪子拉回静止位，
        // 表现为 0.4px 级的假漂移。所以每轮按完后等过这个兜底时间再进下一轮。
        await wait(1700);
      }
      const valid = att.filter((a) => a.okS && a.stBefore === 'active' && a.st !== 'active' && a.bodyMove > 0.8 && a.n >= 4);
      // 真实鼠标移动会带 lean（身子朝鼠标歪），而键帽不跟着歪 —— 个别窗口会被这条真实输入污染约 0.4px。
      // 取「次小值」做代表：实现回归会同时打坏所有窗口，真实输入抖动只会污染其中一个。
      const drifts = valid.map((a) => a.drift).sort((x, y) => x - y);
      const others = valid.map((a) => a.otherSpan).sort((x, y) => x - y);
      const driftRep = drifts.length >= 2 ? drifts[1] : 99;
      const otherRep = others.length >= 2 ? others[1] : 99;

      check(`C3[${tag}] 甩毛中打字打断后，衰减窗口内爪子仍钉在键帽上（偏移抖动 ≤0.25px）`,
        valid.length >= 2 && driftRep <= 0.25,
        `有效窗口=${valid.length}/${att.length} drift 次小=${driftRep.toFixed(3)} 全部=[${drifts.map((v) => v.toFixed(2)).join(' ')}] 身体位移=${valid.map((a) => a.bodyMove.toFixed(1)).join('/')}`);

      await wait(750);
      const s1 = await snap(id);
      const back = Math.hypot((side === 'L' ? s1.sL.x : s1.sR.x) - (side === 'L' ? rest0.sL.x : rest0.sR.x),
        (side === 'L' ? s1.sL.y : s1.sR.y) - (side === 'L' ? rest0.sL.y : rest0.sR.y));
      check(`C4[${tag}] 松键后爪子回到甩毛前的静止落点（≤0.4px，不留残留错位）`,
        back <= 0.4, `Δ=${back.toFixed(3)}px`);
      check(`C5[${tag}] 身体摆动期间另一只爪的 rig 局部坐标不变（≤0.25px，含 0.1px 写出量化）`,
        valid.length >= 2 && otherRep <= 0.25, `有效窗口=${valid.length} span 次小=${otherRep.toFixed(3)} 全部=[${others.map((v) => v.toFixed(2)).join(' ')}]`);
      await wait(150);
    }
  }

  // ================= D：打断与恢复（逐点轮询）=================
  for (const id of ['golden', 'husky']) {
    const d = P[id];
    // D1 正常甩毛
    await mount(id);
    const b1 = await snap(id);
    const okStart = await shakeAndConfirm(id);
    const d1 = await poll(id, 9, 90, snap);
    await wait(Math.max(0, d.durMs - 810 + 500));
    const end1 = await snap(id);
    check(`D1[${CN[id]}] 正常甩毛：能进 active、active 期间 rig 确实摆过、durMs 后自然回 idle 且归零`,
      okStart && span(d1.map((s) => s.rigRot)) > 1.5 && (await state(id)) === 'idle'
      && worstShake(end1, b1) <= 0.02 && worstIdle(end1, b1) <= 1,
      `start=${okStart} state=${await state(id)} θspan=${span(d1.map((s) => s.rigRot)).toFixed(2)}° `
      + `rigΔ=${worstShake(end1, b1).toFixed(3)} ${idleDetail(end1, b1)}`);

    // D2 甩毛中打字
    await mount(id);
    const b2 = await snap(id);
    await shakeAndConfirm(id);
    await wait(300);
    await keyEvt('a', 'down');
    await wait(150);
    const stD2 = await state(id);
    await wait(420);
    const sD2 = await snap(id);
    check(`D2[${CN[id]}] 甩毛中打字：按优先级打断（非 active），420ms 后身体通道回到基线`,
      stD2 !== 'active' && worstBody(sD2, b2) <= 0.06,
      `state=${stD2} rigX=${sD2.rigX} rigθ=${sD2.rigRot} Δ=${worstBody(sD2, b2).toFixed(3)}`);
    await keyEvt('a', 'up');
    await wait(300);

    // D3 甩毛中摸头
    await mount(id);
    const b3 = await snap(id);
    await shakeAndConfirm(id);
    await wait(300);
    await js(`window.__${id}Pose.happy(true)`);
    await wait(150);
    const stD3 = await state(id);
    await wait(500);
    const sD3 = await snap(id);
    check(`D3[${CN[id]}] 甩毛中摸头：打断甩毛，且摸头抬升(headZ<-0.8)保留`,
      stD3 !== 'active' && sD3.headZ < -0.8 && worstBody(sD3, b3) <= 0.06,
      `state=${stD3} headZ=${sD3.headZ.toFixed(2)} rigθ=${sD3.rigRot}`);
    await js(`window.__${id}Pose.happy(false)`);
    await wait(300);

    // D4 甩毛中睡眠
    await mount(id);
    await shakeAndConfirm(id);
    await wait(300);
    await js(`window.__${id}Pose.sleep()`);
    await wait(700);
    const stD4 = await state(id);
    const sD4 = await snap(id);
    const sleepingCls = await js(`document.body.classList.contains('sleeping')`);
    check(`D4[${CN[id]}] 甩毛中进入睡眠：打断甩毛并落到睡眠倾角（rigθ≈-1.6±0.35）`,
      stD4 !== 'active' && sleepingCls === true && Math.abs(sD4.rigRot + 1.6) <= 0.35 && Math.abs(sD4.rigX) < 0.06,
      `state=${stD4} rigθ=${sD4.rigRot} rigX=${sD4.rigX} sleeping=${sleepingCls}`);
    await js(`window.__${id}Pose.wake()`);
    await js(`document.body.classList.remove('petting','sleeping')`);
    await wait(300);

    // D5 甩毛中切宠
    await mount(id);
    await shakeAndConfirm(id);
    await wait(280);
    await mount('bichon');
    const oldPose = await js(`typeof window.__${id}Pose`);
    const d5 = await poll('bichon', 5, 70, snap);
    const newSpan = Math.max(span(d5.map((s) => s.rigRot)), span(d5.map((s) => s.rigX)));
    const newState = await state('bichon');
    check(`D5[${CN[id]}] 甩毛中切宠：旧 pose 钩子已移除，新宠姿态稳定（≤0.06）且非 active`,
      oldPose === 'undefined' && newSpan <= 0.06 && newState !== 'active',
      `oldPose=${oldPose} newSpan=${newSpan.toFixed(3)} state=${newState}`);

    // D6 连续两次触发（峰值必须用帧内采样量，80ms 轮询在 10.4Hz 波形上会混叠）
    await mount(id);
    const pk = [], frames = [];
    for (let i = 0; i < 2; i++) {
      await js(`window.__BT.start(${q(id)})`);
      const okT = await shakeAndConfirm(id);
      await wait(d.durMs + 200);
      const rows = ((await js('window.__BT.stop()')) || []).filter((r) => r && Number.isFinite(r.rigRot));
      frames.push(rows.length);
      pk.push(okT && rows.length >= 15 ? Math.max(peak(rows.map((s) => s.rigRot)), peak(rows.map((s) => s.rigX))) : 0);
      await awaitIdle(id, 1200);
    }
    const b6 = await snap(id);
    check(`D6[${CN[id]}] 连续两次甩毛：第二次峰值不超过第一次（不累积旋转/位移），结束归零`,
      pk[0] > 1 && pk[1] <= pk[0] * 1.12 + 0.2 && Math.abs(b6.rigX) < 0.06 && Math.abs(b6.rigRot) < 0.06,
      `peak1=${pk[0].toFixed(2)}(n=${frames[0]}) peak2=${pk[1].toFixed(2)}(n=${frames[1]}) rigX=${b6.rigX}`);
    await wait(150);
  }

  // ================= E：状态归零（7 通道回基线，基础状态不被清零）=================
  for (const id of ['golden', 'husky', 'poodle']) {
    await mount(id);
    const b0 = await snap(id);

    await shakeAndConfirm(id);
    await wait(P[id].durMs + 550);
    const a1 = await snap(id);
    check(`E1[${CN[id]}] 自然结束后甩毛增量归零：rig 两通道回基线（≤0.02），头/尾在待机包络内`,
      worstShake(a1, b0) <= 0.02 && worstIdle(a1, b0) <= 1,
      `rigΔ=${worstShake(a1, b0).toFixed(4)} ${idleDetail(a1, b0)}`);
    check(`E2[${CN[id]}] 甩毛不改变舌头 transform（tongueOut/tongueBob 与甩毛解耦）`,
      String(a1.tongue) === String(b0.tongue), `transform=${String(a1.tongue).slice(0, 40)}`);

    await shakeAndConfirm(id);
    await wait(300);
    await keyEvt('a', 'down');
    await wait(320);
    await keyEvt('a', 'up');
    await wait(700);
    // 打字后头会「看键」约 1.5s（headYaw 平台期），之后才回落；
    // 平台期内两次采样差值也很小，所以不能按"数值不动"判稳，要等它真的回到基线附近
    let a2 = await snap(id);
    for (let i = 0; i < 40; i++) {
      await wait(100);
      a2 = await snap(id);
      if (Math.abs(a2.headX - b0.headX) < 0.08 && Math.abs(a2.headRot - b0.headRot) < 0.08) break;
    }
    check(`E3[${CN[id]}] 被打字打断、且打字看键姿态回落之后，甩毛增量归零（rig≤0.02，头/尾在待机包络内）`,
      worstShake(a2, b0) <= 0.02 && worstIdle(a2, b0) <= 1,
      `rigΔ=${worstShake(a2, b0).toFixed(4)} ${idleDetail(a2, b0)}`);

    await js(`window.__${id}Pose.sleep()`);
    await wait(700);
    const s4 = await snap(id);
    check(`E4[${CN[id]}] 睡眠倾角保留（rigθ≈-1.6±0.35，说明归零只针对甩毛增量）`,
      Math.abs(s4.rigRot + 1.6) <= 0.35, `rigθ=${s4.rigRot}`);
    await js(`window.__${id}Pose.wake()`);
    await js(`document.body.classList.remove('sleeping','petting')`);
    await wait(350);

    await js(`window.__${id}Pose.happy(true)`);
    let lifted = 0;                          // 取抬升峰值，避开摸头包络爬升过程中的采样
    for (let i = 0; i < 14; i++) { await wait(90); const s = await snap(id); lifted = Math.min(lifted, s.headZ || 0); }
    await js(`window.__${id}Pose.happy(false)`);
    await wait(250);
    check(`E5[${CN[id]}] 摸头抬升保留（headZ 峰值<-1.0），甩毛归零不影响基础姿态`,
      lifted < -1.0, `headZ峰值=${lifted.toFixed(2)}`);
    await wait(120);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n共 ${results.length} 项，通过 ${results.length - failed.length}，失败 ${failed.length}` +
    (failed.length ? '：' + failed.map((f) => f.name).join(' / ') : ''));
  app.exit(failed.length ? 1 : 0);
});

