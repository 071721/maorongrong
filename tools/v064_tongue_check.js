// EPIPE 防护（与其它回归脚本一致）：管道被关掉时不要顶出 JS 错误弹窗
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6.4 稳定性修复 Batch 1（Batch 1.1 补边界保护）：狗狗吐舌接共通状态机
   用法: electron tools/v064_tongue_check.js
   ---- 判定口径 ----
   全部读真实 DOM 的属性（opacity / transform），不看源码里有没有某个变量：
     · 狗舌头节点在 {p}-head 组里，坐标就是头局部，基准 transform 出自生成器
     · 共通层 dogBehavior 给 tongueOut(0..1) / tongueBob(±1.6px)
     · 期望：伸出量跟开心值走 → y = 基准y + tOut*2 + bob，scaleY = 0.35 + tOut*0.65
   猫只做「与改前一致」的旁证，不参与修复。
   E 段（Batch 1.1）：舌头基准解析的边界保护 —— 损坏/缺失一律走兜底，绝不输出 NaN。 */
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 220) : ''}`);
};

// 带舌头节点的六只狗（生成器里 tongue=True 的全部）
const DOGS = ['golden', 'samoyed', 'bordercollie', 'rural', 'poodle', 'bichon'];
const CN = { golden: '金毛', samoyed: '萨摩耶', bordercollie: '边牧', rural: '田园犬', poodle: '贵宾', bichon: '比熊' };
// index.html 里各犬种舌头的原始基准（改外观就会被这条抓住）
const BASE_TF = {
  golden: 'translate(340 278) scale(1 .35)',
  samoyed: 'translate(340 272) scale(1 .35)',
  bordercollie: 'translate(340 277) scale(1 .35)',
  rural: 'translate(340 276) scale(1 .35)',
  poodle: 'translate(340 274) scale(1 .35)',
  bichon: 'translate(340 276) scale(1 .35)'
};

const mkManifest = (id, adapter) => ({
  manifestVersion: 1, id: 'official.' + id + '.default', name: { 'zh-CN': id },
  version: '1.0.0', author: 't',
  runtime: { adapter, minVersion: '0.3.0' }, appearance: { type: 'svg' },
  animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
});

// "translate(340 278) scale(1 .35)"
const parseTf = (tf) => {
  const m = /translate\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)\s*scale\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/.exec(tf || '');
  return m ? { x: +m[1], y: +m[2], sx: +m[3], sy: +m[4] } : null;
};

const boot = () => {
  process.env.TEST_MANIFEST = JSON.stringify(mkManifest('cat', 'cat'));
};

app.disableHardwareAcceleration();
boot();

app.whenReady().then(async () => {
  // ---------- A. 静态：舌头节点与基准 transform 未被改动（外观零变化） ----------
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const missing = DOGS.filter((id) => !html.includes(`id="${id}-tongue" transform="${BASE_TF[id]}"`));
  check('A1: 六只狗的舌头节点基准 transform 原样保留（外观未改）',
    missing.length === 0, missing.join(','));

  const win = new BrowserWindow({
    x: -2400, y: 0, width: 380, height: 500, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: { preload: path.join(__dirname, 'glint_stub.js'), contextIsolation: true,
      nodeIntegration: false, backgroundThrottling: false }
  });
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
  const tongue = (p) => js(`(() => { const t = document.getElementById('${p}-tongue');
    return t ? { op: t.getAttribute('opacity'), tf: t.getAttribute('transform') } : null; })()`);
  const stageShown = (id) => js(`(() => { const el = document.getElementById('pet-${id}');
    return !!el && el.style.display !== 'none'; })()`);

  // ---------- B. 六只狗：伸出 / 喘动 / 收回 / 睡眠打断 / 不偏嘴 ----------
  for (const id of DOGS) {
    const pose = `window.__${id}Pose`;
    await clearState();
    await mount(id);
    const base = await tongue(id);
    const b = parseTf(base && base.tf);
    check(`B1[${CN[id]}] 初始不吐舌（opacity 0，基准位）`,
      !!base && base.op === '0' && !!b, base && (base.op + ' | ' + base.tf));

    await js(`${pose}.happy(true)`);
    await wait(900);
    const ext = await tongue(id);
    const e = parseTf(ext && ext.tf);
    check(`B2[${CN[id]}] 开心时舌头正常伸出（透明度 >0.5）`,
      !!ext && parseFloat(ext.op) > 0.5, ext && ext.op);
    check(`B3[${CN[id]}] 伸出幅度跟开心值走（scaleY 0.35→≈1，纵向拉长 >0.5）`,
      !!e && !!b && (e.sy - b.sy) > 0.5 && e.sy <= 1.02, e && ('sy ' + b.sy + '→' + e.sy));
    check(`B4[${CN[id]}] 舌头仍从嘴里伸出（x 不动、y 只前进 ≤3.7px，不悬空不穿脸）`,
      !!e && !!b && Math.abs(e.x - b.x) < 0.01 && (e.y - b.y) >= -2.0 && (e.y - b.y) <= 3.7,
      e && ('dx ' + (e.x - b.x).toFixed(2) + ' dy ' + (e.y - b.y).toFixed(2)));

    // 喘动：连续采样看 y 有没有起伏（bobAmp 1.6 * tOut）
    // Batch 1.1：窗口 500ms → 720ms，覆盖两个以上 bobMs=320 周期，避免采样相位撞车误判
    const ys = [];
    for (let i = 0; i < 12; i++) {
      await wait(60);
      const s = await tongue(id);
      const pr = parseTf(s && s.tf);
      if (pr) ys.push(pr.y);
    }
    const uniq = new Set(ys.map((v) => v.toFixed(2))).size;
    const span = ys.length ? Math.max(...ys) - Math.min(...ys) : 0;
    check(`B5[${CN[id]}] 开心时上下喘动（y 有起伏，幅度 ≤3.6px）`,
      uniq >= 3 && span > 0.3 && span <= 3.6, `uniq=${uniq} span=${span.toFixed(2)}`);

    await js(`${pose}.happy(false)`);
    await wait(1600);
    const back = await tongue(id);
    check(`B6[${CN[id]}] 开心结束舌头自然收回并精确复位（无残留）`,
      !!back && back.op === '0' && back.tf === BASE_TF[id], back && (back.op + ' | ' + back.tf));

    // 睡眠打断：伸着舌头直接睡
    await js(`${pose}.happy(true)`);
    await wait(800);
    await js(`${pose}.sleep()`);
    await wait(500);
    const slept = await tongue(id);
    const sleeping = await js(`document.body.classList.contains('sleeping')`);
    check(`B7[${CN[id]}] 开心过程中进入睡眠，舌头收回`,
      !!slept && slept.op === '0' && slept.tf === BASE_TF[id] && sleeping === true,
      slept && (slept.op + ' | ' + slept.tf + ' | sleeping=' + sleeping));
    await js(`${pose}.wake()`);
    await clearState();
    await wait(300);
  }

  // ---------- C. 切宠物：旧宠物的舌头不能把伸出状态留在 DOM 里 ----------
  await clearState();
  await mount('golden');
  await js(`window.__goldenPose.happy(true)`);
  await wait(900);
  const beforeSwitch = await tongue('golden');
  await mount('shiba');
  await wait(600);
  const afterSwitch = await tongue('golden');
  const oldHidden = await stageShown('golden');
  check('C1: 开心过程中切换宠物，旧宠舌头不残留（opacity 0 + 基准位 + 舞台已隐藏）',
    parseFloat(beforeSwitch && beforeSwitch.op) > 0.5
      && !!afterSwitch && afterSwitch.op === '0' && afterSwitch.tf === BASE_TF.golden
      && oldHidden === false,
    JSON.stringify({ before: beforeSwitch, after: afterSwitch, oldHidden }));

  // ---------- D. 猫：舔毛行为与改前一致（本次不改猫） ----------
  await clearState();
  await mount('sphynx');
  const catBase = await tongue('sp');
  await js(`window.__sphynxPose.groom()`);
  let catPeak = 0;
  for (let i = 0; i < 12; i++) {
    await wait(130);
    const s = await tongue('sp');
    if (s) catPeak = Math.max(catPeak, parseFloat(s.op) || 0);
  }
  check('D1: 花纹猫舔毛时舌头照常亮起（改前行为不变）',
    catPeak > 0.5 && !!catBase && catBase.op === '0', `peak=${catPeak}`);

  // ---- v0.6.4 CAT-T1 复核纠错 ----
  // 旧 D2 拿 #cg-tongue 去验黑猫舔毛，峰值恒为 0 还判通过 —— 其实是查了柯基的节点。
  // 实际归属：#tongue 在 #pet-cat（黑猫，#cat-root 下），#cg-tongue 在 #pet-corgi（柯基）。
  // 这三条把「黑猫查自己、柯基不被串」钉住，防止以后有人因为两个名字不同就互相对调。
  const rawTongue = (id) => js(`(() => { const t = document.getElementById(${JSON.stringify(id)});
    return t ? { op: t.getAttribute('opacity'), tf: t.getAttribute('transform') } : null; })()`);
  const ownerOf = () => js(`(() => {
    const t = document.getElementById('tongue'), c = document.getElementById('cg-tongue');
    const stage = (el) => (el && el.closest('.pet-stage') ? el.closest('.pet-stage').id : null);
    return { tongue: stage(t), cg: stage(c), hasTongue: !!t, hasCg: !!c };
  })()`);

  await clearState();
  await mount('cat');
  const cgBefore = await rawTongue('cg-tongue');
  await js(`window.__catPose.groom()`);
  let mainCatPeak = 0, mainCatBad = 0, mainCatN = 0;
  for (let i = 0; i < 12; i++) {
    await wait(130);
    const s = await rawTongue('tongue');
    if (s) {
      mainCatN++;
      mainCatPeak = Math.max(mainCatPeak, parseFloat(s.op) || 0);
      if (/NaN|Infinity|undefined/.test(String(s.tf))) mainCatBad++;
    }
  }
  const cgDuring = await rawTongue('cg-tongue');
  const owner = await ownerOf();

  check('D2: 主黑猫舔毛确实驱动自己的 #tongue（透明度亮起、transform 全为有限值）',
    mainCatN === 12 && mainCatPeak > 0.5 && mainCatBad === 0,
    `peak=${mainCatPeak} nan=${mainCatBad} n=${mainCatN}`);

  check('D3: 舌头节点归属不串（#tongue 只在 pet-cat、#cg-tongue 只在 pet-corgi，黑猫舔毛期间不动柯基节点）',
    !!owner && owner.tongue === 'pet-cat' && owner.cg === 'pet-corgi' && owner.hasTongue && owner.hasCg
      && !!cgBefore && !!cgDuring && cgDuring.tf === cgBefore.tf && cgDuring.op === cgBefore.op,
    JSON.stringify({ owner, cgBefore, cgDuring }));

  await clearState();
  await mount('corgi');
  const corgiBase = await tongue('cg');
  await js(`window.__corgiPose.happy(true)`);
  let corgiPeak = 0, corgiBad = 0;
  for (let i = 0; i < 8; i++) {
    await wait(140);
    const s = await tongue('cg');
    if (s) {
      corgiPeak = Math.max(corgiPeak, parseFloat(s.op) || 0);
      if (/NaN|Infinity|undefined/.test(String(s.tf))) corgiBad++;
    }
  }
  check('D4: 柯基 #cg-tongue 由柯基自己驱动（吐舌正常、无 NaN，独立于黑猫）',
    !!corgiBase && parseFloat(corgiBase.op) === 0 && corgiPeak > 0.5 && corgiBad === 0,
    `peak=${corgiPeak} nan=${corgiBad} base=${corgiBase && corgiBase.op}`);
  await js(`window.__corgiPose.happy(false)`);
  await wait(600);

  // ---------- E. 边界保护：舌头基准解析失败时不能产出 NaN / undefined ----------
  const TB = await js(`(() => {
    const T = window.MRRFelineTongue;
    if (!T) return null;
    const fin = (o) => !!o && [o.x, o.y, o.sy].every((v) => typeof v === 'number' && Number.isFinite(v))
      && !/NaN|undefined|null/.test(String(o.tf));
    const cases = {
      normal:  T.base('translate(340 278) scale(1 .35)', 270),
      garbage: T.base('translate(NaN NaN) scale(0.95 NaN)', 270),
      noScale: T.base('translate(340 276)', 270),
      empty:   T.base('', 274),
      nulltf:  T.base(null, 272),
      noDefY:  T.base('translate(NaN NaN) scale(0.95 NaN)', undefined),
      nanDefY: T.base('', NaN),
      strDefY: T.base('', 'abc'),
      infDefY: T.base('', Infinity),
      bare:    T.base(undefined, undefined)
    };
    const out = {};
    Object.keys(cases).forEach((k) => { out[k] = { tf: cases[k].tf, x: cases[k].x, y: cases[k].y, sy: cases[k].sy, fallback: cases[k].fallback, ok: fin(cases[k]) }; });
    out.safe = T.SAFE;
    return out;
  })()`);

  check('E1: 舌头基准解析出口可用，安全兜底值为 x=340 / y=276 / scaleY=0.35',
    !!TB && !!TB.safe && TB.safe.x === 340 && TB.safe.y === 276 && TB.safe.sy === 0.35,
    TB && JSON.stringify(TB.safe));

  check('E2: 正常 transform 原样采用（不触发兜底，收回时仍能字符串级复位）',
    !!TB && TB.normal.ok && TB.normal.fallback === false
      && TB.normal.tf === 'translate(340 278) scale(1 .35)'
      && TB.normal.x === 340 && TB.normal.y === 278 && TB.normal.sy === 0.35,
    TB && JSON.stringify(TB.normal));

  check('E3: transform 异常但有品种嘴线时，退回 def.tongueY 且坐标全为有限数字',
    !!TB && ['garbage', 'noScale', 'empty', 'nulltf'].every((k) => TB[k].ok && TB[k].fallback === true)
      && TB.garbage.y === 270 && TB.noScale.y === 270 && TB.empty.y === 274 && TB.nulltf.y === 272
      && [TB.garbage, TB.noScale, TB.empty, TB.nulltf].every((o) => o.x === 340 && o.sy === 0.35),
    TB && JSON.stringify({ garbage: TB.garbage, nulltf: TB.nulltf }));

  check('E4: transform 与 tongueY 都不可用时，落到安全兜底 y=276（无 NaN / undefined）',
    !!TB && ['noDefY', 'nanDefY', 'strDefY', 'infDefY', 'bare'].every((k) => TB[k].ok && TB[k].fallback === true
      && TB[k].y === 276 && TB[k].tf === 'translate(340 276) scale(1 0.35)'),
    TB && JSON.stringify({ noDefY: TB.noDefY, strDefY: TB.strDefY, bare: TB.bare }));

  // 真实 DOM：把节点 transform 改坏 / 删掉，再挂载，走完整渲染路径看有没有 NaN 漏到属性上
  const brokenDom = async (id, tf) => {
    await clearState();
    await js(`(() => { const t = document.getElementById('${id}-tongue');
      ${tf === null ? "t.removeAttribute('transform');" : `t.setAttribute('transform', ${JSON.stringify(tf)});`}
      return 1; })()`);
    await mount(id);
    const p0 = await tongue(id);
    await js(`window.__${id}Pose.happy(true)`);
    await wait(900);
    const p1 = await tongue(id);
    const e1 = parseTf(p1 && p1.tf);
    await js(`window.__${id}Pose.happy(false)`);
    await wait(1600);
    const p2 = await tongue(id);
    // 复原，避免污染后续（本段在最后，仍是干净收尾）
    await js(`(() => { document.getElementById('${id}-tongue').setAttribute('transform', ${JSON.stringify(BASE_TF[id])}); return 1; })()`);
    const clean = (s) => !!s && !/NaN|undefined|null/.test(String(s));
    return { p0, p1, p2, e1, clean: clean(p0 && p0.tf) && clean(p1 && p1.tf) && clean(p2 && p2.tf) };
  };

  const badTf = await brokenDom('golden', 'translate(NaN NaN) scale(0.95 NaN)');
  check('E5: 节点 transform 破损时真实挂载不产生 NaN（伸出正常、收回回到合法基准串）',
    badTf.clean && badTf.p0.op === '0' && badTf.p0.tf === 'translate(340 270) scale(1 0.35)'
      && parseFloat(badTf.p1.op) > 0.5 && !!badTf.e1 && Math.abs(badTf.e1.x - 340) < 0.01
      && badTf.e1.y >= 268 && badTf.e1.y <= 274 && badTf.p2.op === '0' && badTf.p2.tf === badTf.p0.tf,
    JSON.stringify(badTf));

  const noTf = await brokenDom('bichon', null);
  check('E6: 节点完全没有 transform 时真实挂载不产生 NaN（退回品种嘴线并给回合法串）',
    noTf.clean && noTf.p0.op === '0' && noTf.p0.tf === 'translate(340 272) scale(1 0.35)'
      && parseFloat(noTf.p1.op) > 0.5 && !!noTf.e1 && Math.abs(noTf.e1.x - 340) < 0.01
      && noTf.e1.y >= 270 && noTf.e1.y <= 276 && noTf.p2.op === '0' && noTf.p2.tf === noTf.p0.tf,
    JSON.stringify(noTf));

  // E7：部分损坏 —— 前缀合法、尾巴多东西或数字不合法时，必须一律兜底，不能误判成正常路径
  const PARTIAL = [
    ['尾部多余内容', 'translate(340 278) scale(1 .35) extra'],
    ['两个 scale', 'translate(340 278) scale(1 .35) scale(2 2)'],
    ['scaleY 非数字', 'translate(340 278) scale(1 1.2.3)'],
    ['缺 scaleY', 'translate(340 278) scale(1)'],
    ['逗号写法', 'translate(340,278) scale(1,.35)'],
    ['x 是 NaN', 'translate(NaN 278) scale(1 .35)'],
    ['scaleX 为 0', 'translate(340 278) scale(0 .35)'],
    ['scaleX 为负', 'translate(340 278) scale(-1 .35)'],
    ['scaleX 溢出', 'translate(340 278) scale(' + '9'.repeat(400) + ' .35)'],
    ['scaleY 溢出', 'translate(340 278) scale(1 ' + '9'.repeat(400) + ')'],
    ['混入 skew', 'translate(340 278) skewX(10)'],
    ['顺序颠倒', 'scale(1 .35) translate(340 278)']
  ];
  const part = await js(`(() => {
    const T = window.MRRFelineTongue;
    return ${JSON.stringify(PARTIAL)}.map(([label, s]) => {
      const b = T.base(s, 270);
      return { label, tf: b.tf, x: b.x, y: b.y, sx: b.sx, sy: b.sy, fallback: b.fallback,
        ok: [b.x, b.y, b.sx, b.sy].every((v) => typeof v === 'number' && Number.isFinite(v))
          && !/NaN|undefined|null/.test(String(b.tf)) };
    });
  })()`);
  const partBad = (part || []).filter((r) => !r.ok || r.fallback !== true);
  check('E7: 部分损坏的 transform 一律走兜底（尾部多余 / 数字非法 / 缺项 / 0 或负缩放 / 顺序颠倒）',
    !!part && part.length === PARTIAL.length && partBad.length === 0
      && part.every((r) => r.y === 270 && r.tf === 'translate(340 270) scale(1 0.35)'),
    partBad.length ? JSON.stringify(partBad) : JSON.stringify((part || []).map((r) => r.fallback)));

  // E8：只读保护 —— 常量与导出对象被改写/删除时不得生效
  const ro = await js(`(() => {
    const T = window.MRRFelineTongue, S = T.SAFE;
    const out = { frozenT: Object.isFrozen(T), frozenS: Object.isFrozen(S), baseIsFn: typeof T.base === 'function' };
    try { S.y = 999; } catch (e) { out.safeWriteY = e.name; }
    try { S.x = 0; } catch (e) { out.safeWriteX = e.name; }
    try { T.base = null; } catch (e) { out.baseWrite = e.name; }
    try { delete T.base; } catch (e) { out.baseDelete = e.name; }
    out.yAfter = S.y; out.xAfter = S.x;
    out.baseAfter = typeof T.base; out.sameSafe = T.SAFE === S;
    return out;
  })()`);
  check('E8: 安全常量与全局导出只读（冻结后改写 / 删除均不生效）',
    !!ro && ro.frozenT === true && ro.frozenS === true && ro.baseIsFn === true
      && ro.yAfter === 276 && ro.xAfter === 340 && ro.baseAfter === 'function' && ro.sameSafe === true,
    JSON.stringify(ro));

  // E8.1：window 属性本身也不可替换（否则 window.MRRFelineTongue = null 就绕过了对象冻结）
  const roG = await js(`(() => {
    const before = window.MRRFelineTongue;
    const d = Object.getOwnPropertyDescriptor(window, 'MRRFelineTongue') || {};
    const out = { writable: d.writable, configurable: d.configurable, enumerable: d.enumerable, isAccessor: !!(d.get || d.set) };
    try { window.MRRFelineTongue = null; } catch (e) { out.assignErr = e.name; }
    out.afterAssign = window.MRRFelineTongue === before;
    try { Object.defineProperty(window, 'MRRFelineTongue', { value: null }); } catch (e) { out.redefErr = e.name; }
    out.afterRedef = window.MRRFelineTongue === before;
    try { delete window.MRRFelineTongue; } catch (e) { out.delErr = e.name; }
    out.afterDelete = window.MRRFelineTongue === before;
    out.stillUsable = typeof window.MRRFelineTongue.base === 'function' && window.MRRFelineTongue.SAFE.y === 276;
    return out;
  })()`);
  check('E8.1: window.MRRFelineTongue 属性不可写/不可重配置，整体替换、重定义、删除均不生效',
    !!roG && roG.writable === false && roG.configurable === false && roG.isAccessor === false
      && roG.afterAssign === true && roG.afterRedef === true && roG.afterDelete === true
      && roG.stillUsable === true,
    JSON.stringify(roG));

  // E9：连续回退 + 原地重复挂载的稳定性（同一个损坏节点上反复开心/收回，再重挂一次）
  await clearState();
  await js(`(() => { document.getElementById('golden-tongue')
    .setAttribute('transform', 'translate(340 278) scale(1 .35) extra'); return 1; })()`);
  await mount('golden');
  const SYN = 'translate(340 270) scale(1 0.35)';   // 金毛 def.tongueY = 270 时的安全基准串
  const cycle = async () => {
    const p0 = await tongue('golden');
    await js(`window.__goldenPose.happy(true)`);
    await wait(900);
    const p1 = await tongue('golden');
    await js(`window.__goldenPose.happy(false)`);
    await wait(1600);
    const p2 = await tongue('golden');
    return { p0, p1, p2 };
  };
  const c1 = await cycle();
  const c2 = await cycle();
  await mount('golden');            // 重复挂载：旧实例 cleanup 先复位，新实例再重新捕获基准
  const c3 = await cycle();
  const cycOk = (c) => !!c.p0 && c.p0.op === '0' && c.p0.tf === SYN
    && !!c.p1 && parseFloat(c.p1.op) > 0.5 && !/NaN|undefined|null/.test(String(c.p1.tf))
    && !!c.p2 && c.p2.op === '0' && c.p2.tf === SYN;
  check('E9: 连续两轮回退 + 原地重复挂载后仍稳定复位于合法基准串（无 NaN 残留）',
    cycOk(c1) && cycOk(c2) && cycOk(c3), JSON.stringify({ c1, c2, c3 }));
  await js(`(() => { document.getElementById('golden-tongue')
    .setAttribute('transform', ${JSON.stringify(BASE_TF.golden)}); return 1; })()`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n共 ${results.length} 项，通过 ${results.length - failed.length}，失败 ${failed.length}` +
    (failed.length ? '：' + failed.map((f) => f.name).join(' / ') : ''));
  app.exit(failed.length ? 1 : 0);
});
