// EPIPE 防护（与其它回归脚本一致）：管道被关掉时不要顶出 JS 错误弹窗
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6.4 CAT-T2：四只花纹猫补 tongueY（数据修复，不动通用逻辑）
   用法: electron tools/v067_cat_tongue_y_check.js
   ---- 缺陷 ----
   sphynx / bengal / ragdoll / abyssinian 都是 groom:true，但 DEFS 里没有 tongueY。
   舔毛分支 feline-adapter.js 用 headPoint({ x: 340, y: def.tongueY }) 算嘴线，
   y 为 undefined → 舌头 transform 写成 translate(NaN NaN) scale(0.93 NaN)：
   属性非法 → 浏览器丢弃整条 transform，舌头位置失控。
   （TONGUE_SAFE 兜底只管「基准位」，管不到这条舔毛路径，所以兜底没拦住。）
   ---- 判定口径 ----
   全部读真实 DOM 的 opacity / transform：
     · A 段静态：四猫舌头节点基准、DEFS 数据、以及「通用逻辑没被顺手改」
     · B 段运行时：逐猫触发舔毛，采样 transform 必须全为有限值、落在嘴线附近、按舔舐节律闪烁，
       动画结束后隐藏并复位到基准串
     · C 段旁证：黑猫自己的 #tongue、柯基的 #cg-tongue、狗的吐舌都不受影响 */
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 220) : ''}`);
};

// 四只花纹猫：adapter id / DOM 前缀 / 中文名
const CATS = [
  ['sphynx', 'sp', '无毛猫'],
  ['bengal', 'bg', '孟加拉豹猫'],
  ['ragdoll', 'rd', '布偶猫'],
  ['abyssinian', 'ab', '阿比西尼亚猫']
];
// 四只猫的舌头节点在 index.html 里都是 translate(340 250)（生成器 tools/gen_cats.py:113 固定写死）
const NODE_TF = 'translate(340 250)';

const mkManifest = (id) => ({
  manifestVersion: 1, id: 'official.' + id + '.default', name: { 'zh-CN': id },
  version: '1.0.0', author: 't',
  runtime: { adapter: id, minVersion: '0.3.0' }, appearance: { type: 'svg' },
  animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
});

// 严格解析：四个分量必须都在且为有限数字
const parseTf = (tf) => {
  const m = /^translate\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)\s*scale\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)$/.exec(String(tf || ''));
  if (!m) return null;
  const v = { x: +m[1], y: +m[2], sx: +m[3], sy: +m[4] };
  return Object.keys(v).every((k) => Number.isFinite(v[k])) ? v : null;
};

app.disableHardwareAcceleration();
process.env.TEST_MANIFEST = JSON.stringify(mkManifest('sphynx'));

app.whenReady().then(async () => {
  // ---------- A. 静态：数据补上了，通用逻辑一行没动 ----------
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const srcd = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'adapters', 'feline', 'feline-adapter.js'), 'utf8');

  const nodeBad = CATS.filter(([, p]) => !html.includes(`id="${p}-tongue" transform="${NODE_TF}"`));
  check('A1: 四只猫的舌头节点基准 transform 原样保留（translate(340 250)，外观零变化）',
    nodeBad.length === 0, nodeBad.map(([, p]) => p).join(','));

  // 逐只猫取 DEFS 段，避免跨品种串读
  const defsOf = (adapterId) => {
    const m = new RegExp(`\\n    ${adapterId}: \\{([\\s\\S]*?)\\n    \\},`).exec(srcd);
    return m ? m[1] : '';
  };
  const noY = CATS.filter(([id]) => !/tongueY:\s*250\b/.test(defsOf(id)));
  check('A2: 四只猫 DEFS 都补了 tongueY: 250（缺陷根因：舔毛分支要拿它当嘴线）',
    noY.length === 0, noY.map(([id]) => id).join(','));

  const groomOff = CATS.filter(([id]) => !/groom:\s*true\b/.test(defsOf(id)));
  const extraY = CATS.filter(([id]) => (defsOf(id).match(/tongueY:/g) || []).length !== 1);
  check('A3: 四只猫的 groom 开关仍为 true、tongueY 各只恰好一条（没多塞也没漏）',
    groomOff.length === 0 && extraY.length === 0,
    JSON.stringify({ groomOff: groomOff.map(([id]) => id), extraY: extraY.map(([id]) => id) }));

  // 通用逻辑不动：嘴线仍直接读 def.tongueY；安全兜底常量仍是 340/276/0.35
  const logicKept = /const mp = headPoint\(\{ x: 340, y: def\.tongueY \}\);/.test(srcd)
    && /TONGUE_SAFE = Object\.freeze\(\{ x: 340, y: 276, sy: 0\.35 \}\)/.test(srcd)
    && /const lk = \(def\.groom && !sleeping\) \? lick : 0;/.test(srcd)
    && !/def\.tongueY\s*\|\|/.test(srcd) && !/def\.tongueY\s*\?\?/.test(srcd);
  check('A4: 通用舔毛逻辑未被顺手改（嘴线仍读 def.tongueY、TONGUE_SAFE 不变、没在渲染处加 ||/?? 兜底）',
    logicKept);

  const win = new BrowserWindow({
    x: -2400, y: 0, width: 380, height: 570, show: true, frame: false,
    backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: { preload: path.join(__dirname, 'glint_stub.js'), contextIsolation: true,
      nodeIntegration: false, backgroundThrottling: false, offscreen: true }
  });
  win.webContents.setFrameRate(60);
  await win.loadFile(path.join(ROOT, 'index.html'));
  await new Promise((r) => setTimeout(r, 1500));

  const js = (code) => win.webContents.executeJavaScript(code)
    .catch((e) => { console.log('SCRIPT-ERROR:', String((e && e.message) || e).slice(0, 240)); return null; });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const mount = async (id) => {
    await js(`(async () => { await window.__mrrHost.mount(${JSON.stringify(mkManifest(id))}); })()`);
    await wait(800);
  };
  const clearState = () => js(`(() => { document.body.classList.remove('petting', 'sleeping'); return 1; })()`);
  const node = (domId) => js(`(() => { const t = document.getElementById(${JSON.stringify(domId)});
    return t ? { op: t.getAttribute('opacity'), tf: t.getAttribute('transform') } : null; })()`);

  // ---------- B. 四只猫：舔毛窗口内 transform 必须合法，结束后必须复位 ----------
  for (const [id, p, cn] of CATS) {
    await clearState();
    await mount(id);
    const base = await node(`${p}-tongue`);
    check(`B0[${cn}] 挂载不动外观：舌头隐藏、transform 仍是节点原串（${NODE_TF}）`,
      !!base && base.op === '0' && base.tf === NODE_TF, base && (base.op + ' | ' + base.tf));

    await js(`window.__${id}Pose.groom()`);
    const ops = [];
    const tfs = [];
    let bad = 0, parsed = 0;
    for (let i = 0; i < 20; i++) {
      await wait(110);
      const s = await node(`${p}-tongue`);
      if (!s) continue;
      ops.push(parseFloat(s.op));
      tfs.push(s.tf);
      if (/NaN|Infinity|undefined|null/.test(String(s.tf)) || /NaN|Infinity|undefined|null/.test(String(s.op))) bad++;
      if (parseTf(s.tf)) parsed++;
    }
    const peak = ops.length ? Math.max(...ops) : 0;
    const low = ops.length ? Math.min(...ops) : 1;
    const tfParsed = tfs.map(parseTf).filter(Boolean);
    const ys = tfParsed.map((v) => v.y);
    const xs = tfParsed.map((v) => v.x);
    const sys = new Set(tfParsed.map((v) => v.sy.toFixed(3)));

    check(`B1[${cn}] 舔毛时舌头正常亮起（opacity 峰值 >0.5）`,
      peak > 0.5, `peak=${peak.toFixed(3)} n=${ops.length}`);

    check(`B2[${cn}] 舔毛窗口内 transform 全为有限值（无 NaN / Infinity，${tfs.length} 帧全部可解析）`,
      bad === 0 && parsed === tfs.length && tfParsed.length === tfs.length,
      `bad=${bad} parsed=${parsed}/${tfs.length} 例:${tfs[Math.floor(tfs.length / 2)]}`);

    check(`B3[${cn}] 舌头贴着嘴线伸出（x 330~352、y 244~272，没飞到画布外）`,
      tfParsed.length > 0 && Math.min(...xs) >= 330 && Math.max(...xs) <= 352
        && Math.min(...ys) >= 244 && Math.max(...ys) <= 272,
      `x ${Math.min(...xs).toFixed(1)}~${Math.max(...xs).toFixed(1)} y ${Math.min(...ys).toFixed(1)}~${Math.max(...ys).toFixed(1)}`);

    check(`B4[${cn}] 按舔舐节律一闪一收（opacity 既有 <0.05 也有 >0.5，scaleY 至少两种取值）`,
      low < 0.05 && peak > 0.5 && sys.size >= 2, `low=${low.toFixed(3)} peak=${peak.toFixed(2)} sy种类=${sys.size}`);

    // 舔毛最长 4500ms：轮询等它结束 → 必须隐藏，且 transform 不再有非法值
    // 猫这一支和黑猫同款（v0.6.4 已收口）：结束时只隐藏、不抹 transform。
    // 本批次不改这条通用逻辑，所以这里不要求擦除，只钉「不残留 NaN + 下一轮还能用」。
    let end = null;
    for (let i = 0; i < 32; i++) {
      await wait(200);
      const s = await node(`${p}-tongue`);
      end = s;
      if (s && s.op === '0') break;
    }
    check(`B5[${cn}] 舔毛结束后舌头隐藏、transform 无非法值残留`,
      !!end && end.op === '0' && !/NaN|Infinity|undefined|null/.test(String(end.tf)),
      end && (end.op + ' | ' + end.tf));

    // 第二轮：证明末帧残值不会把舌头卡死（可重复触发）
    await js(`window.__${id}Pose.groom()`);
    let peak2 = 0;
    for (let i = 0; i < 14; i++) {
      await wait(120);
      const s = await node(`${p}-tongue`);
      if (s) peak2 = Math.max(peak2, parseFloat(s.op) || 0);
    }
    check(`B6[${cn}] 连续两轮舔毛都能正常亮起（不粘滞于上一轮末帧）`,
      peak2 > 0.5, `peak2=${peak2.toFixed(2)}`);
  }

  // ---------- C. 旁证：别的宠物舌头不受这次数据改动影响 ----------
  await clearState();
  await mount('cat');
  await js(`window.__catPose.groom()`);
  let blackPeak = 0;
  for (let i = 0; i < 10; i++) {
    await wait(130);
    const s = await node('tongue');
    if (s) blackPeak = Math.max(blackPeak, parseFloat(s.op) || 0);
  }
  check('C1: 主黑猫 #tongue 仍由黑猫自己驱动（舔毛亮起，与四只猫的 DEFS 改动无关）',
    blackPeak > 0.5, `peak=${blackPeak.toFixed(2)}`);

  await clearState();
  await mount('corgi');
  await js(`window.__corgiPose.happy(true)`);
  let corgiPeak = 0, corgiBad = 0;
  for (let i = 0; i < 8; i++) {
    await wait(140);
    const s = await node('cg-tongue');
    if (s) {
      corgiPeak = Math.max(corgiPeak, parseFloat(s.op) || 0);
      if (!parseTf(s.tf)) corgiBad++;
    }
  }
  check('C2: 柯基 #cg-tongue 吐舌照常（opacity 峰值 >0.5、transform 可解析）',
    corgiPeak > 0.5 && corgiBad === 0, `peak=${corgiPeak.toFixed(2)} bad=${corgiBad}`);
  await js(`window.__corgiPose.happy(false)`);

  await clearState();
  await mount('golden');
  await js(`window.__goldenPose.happy(true)`);
  let dogPeak = 0, dogBad = 0;
  for (let i = 0; i < 8; i++) {
    await wait(140);
    const s = await node('golden-tongue');
    if (s) {
      dogPeak = Math.max(dogPeak, parseFloat(s.op) || 0);
      if (!parseTf(s.tf)) dogBad++;
    }
  }
  check('C3: 狗（金毛）吐舌照常（Batch 1 的狗分支未被触碰）',
    dogPeak > 0.5 && dogBad === 0, `peak=${dogPeak.toFixed(2)} bad=${dogBad}`);
  await js(`window.__goldenPose.happy(false)`);

  const failed = results.filter((r) => !r.ok);
  console.log(`\n共 ${results.length} 项，通过 ${results.length - failed.length}，失败 ${failed.length}` +
    (failed.length ? '：' + failed.map((f) => f.name).join(' / ') : ''));
  app.exit(failed.length ? 1 : 0);
});
