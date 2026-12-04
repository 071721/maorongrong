// EPIPE 防护（与其它回归脚本一致）：管道被关掉时不要顶出 JS 错误弹窗
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6.3 稳定性修复 Batch 1：狗狗吐舌接共通状态机
   用法: electron tools/v064_tongue_check.js
   ---- 判定口径 ----
   全部读真实 DOM 的属性（opacity / transform），不看源码里有没有某个变量：
     · 狗舌头节点在 {p}-head 组里，坐标就是头局部，基准 transform 出自生成器
     · 共通层 dogBehavior 给 tongueOut(0..1) / tongueBob(±1.6px)
     · 期望：伸出量跟开心值走 → y = 基准y + tOut*2 + bob，scaleY = 0.35 + tOut*0.65
   猫只做「与改前一致」的旁证，不参与修复。 */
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
    const ys = [];
    for (let i = 0; i < 10; i++) {
      await wait(50);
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

  await clearState();
  await mount('cat');
  await js(`window.__catPose.groom('L', false)`);
  let mainCatPeak = 0;
  for (let i = 0; i < 12; i++) {
    await wait(130);
    const s = await tongue('cg');
    if (s) mainCatPeak = Math.max(mainCatPeak, parseFloat(s.op) || 0);
  }
  check('D2: 主黑猫舌头维持改前状态（已知范围外问题，本次未改动）',
    mainCatPeak === 0, `peak=${mainCatPeak}`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n共 ${results.length} 项，通过 ${results.length - failed.length}，失败 ${failed.length}` +
    (failed.length ? '：' + failed.map((f) => f.name).join(' / ') : ''));
  app.exit(failed.length ? 1 : 0);
});
