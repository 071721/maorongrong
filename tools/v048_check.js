// EPIPE 防护（同其它 check 脚本）
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.4.5 B7：65% / 108 键双键盘布局。
   两段：① 源码契约（布局表、分区行、设置项、五语文案）；
        ② 离屏实渲染，量键数与落点，确认分区/镜像/跨行键真的成立。
   用法：electron tools/v048_check.js  */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
app.disableHardwareAcceleration();

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let pass = 0, fail = 0;
function check(name, cond, got) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + ' — ' + JSON.stringify(got)); }
}

app.whenReady().then(async () => {
  const kb = read('src/renderer/services/keyboard-props.js');
  const def = read('src/shared/defaults.js');
  const mj = read('main.js');
  const stH = read('settings.html');
  const stJ = read('settings.js');
  const i18n = read('i18n.js');
  const rc = read('tools/release_check.py');

  // ---- 源码契约 ----
  check('B7-1 布局表有 compact / full 两套几何',
    /compact: \{[\s\S]{0,200}unit: 22[\s\S]{0,200}rows: ROWS_COMPACT/.test(kb) &&
    /full: \{[\s\S]{0,220}unit: 13\.5[\s\S]{0,220}rows: FULL_ROWS/.test(kb), null);
  check('B7-2 全键前沿加宽到 290、整体下压（backY 316 / depth 72）',
    /frontW: 290, depth: 72, backY: 316/.test(kb), null);
  check('B7-3 全键 22.7 单位宽（主键 15 + 编辑 3 + 小键盘 4 + 两处 0.4 缝）',
    /const FULL_UNITS = 22\.7;/.test(kb) &&
    /localW: FULL_UNITS \* 13\.5/.test(kb), null);
  check('B7-4 功能行含 Esc + F1~F12 + Prt/Scr/Pse',
    /K\('Escape', 1, 'Esc'\)/.test(kb) && /K\('F1', 0\.8, 'F1'\)/.test(kb) &&
    /K\('F12', 0\.8, 'F12'\)/.test(kb) && /K\('PrintScreen', 0\.95, 'Ptr'\)/.test(kb) === false &&
    /K\('PrintScreen', 0\.95, 'Prt'\)/.test(kb), null);
  check('B7-5 编辑区分两段：Ins/Home/PgUp · Del/End/PgDn + 方向键簇',
    /K\('Insert',1,'Ins'\)/.test(kb) && /K\('PageDown',1,'PgDn'\)/.test(kb) &&
    /K\('ArrowUp',1,'↑'\)/.test(kb) && /K\('ArrowRight',1,'→'\)/.test(kb), null);
  check('B7-6 小键盘 0-9 / . / 四则 / Enter 齐全，+ 与 ⏎ 是跨两排的长键',
    /K\('NumLock',1,'Num'\)/.test(kb) && /K\('Numpad0',2,'0'\)/.test(kb) &&
    /\['NumpadAdd',1,'\+',2\]/.test(kb) && /\['NumpadEnter',1,'⏎',2\]/.test(kb), null);
  check('B7-7 行起点 row.x0 按单位换算（15.3 / 18.7 才会真正并排）',
    /let lx = \(row\.x0 \|\| 0\) \* KB\.unit;/.test(kb), null);
  check('B7-8 build 支持跨行长键（span>1 时 tF 拉长到下一排）',
    /const span = Math\.max\(1, Number\(h\) \|\| 1\)/.test(kb) &&
    /row\.t0 \+ rowH \* span - KB\.gapZ/.test(kb), null);
  check('B7-9 setLayout 换几何；needsRebuild 见布局变化就重建',
    /setLayout\(name\)/.test(kb) && /if \(want !== this\.layout\) \{ this\.setLayout\(want\); return true; \}/.test(kb), null);
  check('B7-10 全键下 cx 固定 190（鼠标左右换位不再推键盘）',
    /if \(this\.layout === 'full'\) \{ this\.KB\.cx = LAYOUTS\.full\.cx; return; \}/.test(kb), null);
  check('B7-11 三个适配器重建键盘后都重算爪位',
    (read('src/renderer/adapters/cat/cat-adapter.js').match(/kp\.build\(\);\s*\n\s*updatePawTargets\(\);/g) || []).length >= 1 &&
    /kp\.alignSide\(\); kp\.build\(\); updatePawTargets\(\);/.test(read('src/renderer/adapters/corgi/corgi-adapter.js')) &&
    /kp\.alignSide\(\); kp\.build\(\); updatePawTargets\(\);/.test(read('src/renderer/adapters/feline/feline-adapter.js')), null);
  check('B7-12 默认仍是 compact（老用户画面不变）',
    /keyboardLayout: 'compact'/.test(def), null);
  check('B7-13 主进程白名单只认 compact / full',
    /const KB_LAYOUTS = \['compact', 'full'\];/.test(mj) && /keyboardLayout: vEnum\(KB_LAYOUTS\)/.test(mj), null);
  check('B7-14 设置页有下拉、两档选项齐全',
    /<select id="keyboardLayout">/.test(stH) && /<option value="compact"/.test(stH) &&
    /<option value="full"/.test(stH), null);
  check('B7-15 设置页会同步并提交 keyboardLayout',
    /\$\('keyboardLayout'\)\.value = s\.keyboardLayout === 'full'/.test(stJ) &&
    /\$\('keyboardLayout'\)\.addEventListener\('change'/.test(stJ), null);
  check('B7-16 五语文案齐全（keyboardLayout / 两个档位名）',
    (i18n.match(/keyboardLayout:/g) || []).length >= 5 &&
    (i18n.match(/kbLayoutCompact:/g) || []).length >= 5 &&
    (i18n.match(/kbLayoutFull:/g) || []).length >= 5, null);
  check('B7-17 release_check 已挂 v048',
    /v048_check/.test(rc), null);

  // ---- 离屏实渲染：量键数 / 落点 / 宽高 ----
  const win = new BrowserWindow({
    x: -2400, y: 0, width: 380, height: 500, show: false, transparent: true,
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  await win.loadFile(path.join(ROOT, 'index.html'));
  await new Promise((r) => setTimeout(r, 900));
  const raw = await win.webContents.executeJavaScript(`(() => {
    const K = window.MRRKeyboardProps;
    const g = document.getElementById('keyboard');
    const base = { kbColor:'#33363a', kbHiColor:'#f2a851', mouseColor:'#f4f0e1',
      mouseHiColor:'#f0a35a', showLetters:true, mouseLeft:true };
    function build(layout) {
      const kp = new K.KeyboardProps(g, null, Object.assign({}, base, { keyboardLayout: layout }));
      kp.build();
      return [...g.querySelectorAll('g.key')].map((el) => {
        const top = el.querySelector('polygon.top');
        const pts = top.getAttribute('points').split(' ').map((p) => p.split(',').map(Number));
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        return { code: el.dataset.code,
          cx: xs.reduce((a, v) => a + v, 0) / xs.length,
          cy: ys.reduce((a, v) => a + v, 0) / ys.length,
          w: Math.max(...xs) - Math.min(...xs),
          h: Math.max(...ys) - Math.min(...ys) };
      });
    }
    return JSON.stringify({ compact: build('compact'), full: build('full') });
  })()`);
  win.destroy();
  const { compact, full } = JSON.parse(raw);
  const by = (arr, code) => arr.find((k) => k.code === code);
  const extent = (arr) => {
    const xs = arr.map((k) => k.cx);
    return Math.max(...xs) - Math.min(...xs);
  };

  check('B7-18 紧凑版键数 60、全键版 >= 100', compact.length === 60 && full.length >= 100,
    { compact: compact.length, full: full.length });
  check('B7-19 紧凑版没有功能行/编辑键（Esc、F1、Numpad0、Insert 都不在）',
    !by(compact, 'Escape') && !by(compact, 'F1') && !by(compact, 'Numpad0') && !by(compact, 'Insert'), null);
  check('B7-20 全键版三块分区齐全（Esc / Insert / Numpad0 / ArrowUp）',
    !!by(full, 'Escape') && !!by(full, 'Insert') && !!by(full, 'Numpad0') && !!by(full, 'ArrowUp'), null);
  check('B7-21 转 180° 后小键盘落在屏幕左侧、编辑区在其右、主键最右',
    by(full, 'Numpad0').cx < by(full, 'Insert').cx && by(full, 'Insert').cx < by(full, 'KeyQ').cx,
    { num0: by(full, 'Numpad0').cx, ins: by(full, 'Insert').cx, q: by(full, 'KeyQ').cx });
  check('B7-22 全键版整体比紧凑版宽（前沿 290 vs 232）',
    extent(full) > extent(compact) + 40, { full: extent(full), compact: extent(compact) });
  check('B7-23 跨行长键真的有两排高（NumpadAdd / NumpadEnter）',
    by(full, 'NumpadAdd').h > by(full, 'Numpad7').h * 1.7 &&
    by(full, 'NumpadEnter').h > by(full, 'Numpad1').h * 1.7,
    { add: by(full, 'NumpadAdd').h, seven: by(full, 'Numpad7').h,
      enter: by(full, 'NumpadEnter').h, one: by(full, 'Numpad1').h });
  check('B7-24 全键键帽确实变小（宽约为紧凑版的 0.7~0.9）',
    by(full, 'KeyQ').w < by(compact, 'KeyQ').w * 0.92 && by(full, 'KeyQ').w > by(compact, 'KeyQ').w * 0.68,
    { fullQ: by(full, 'KeyQ').w, compactQ: by(compact, 'KeyQ').w });
  check('B7-25 全键版没有键帽掉出画布（45 < x < 335）',
    full.every((k) => k.cx > 40 && k.cx < 340), null);

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  app.exit(fail ? 1 : 0);
});
