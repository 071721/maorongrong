#!/usr/bin/env node
'use strict';
// EPIPE 防护：输出管道被关掉时 console.log 会抛 EPIPE，把 Electron 主进程的错误弹窗顶出来。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6 回归（修复清单 P3-2）：键盘布局边界尺寸测试。
   目的：紧凑 65% 与全键 108 两套布局，在任何允许的对齐组合（左右手鼠标 → cx 变化）下，
   键帽都不能越出 380×500 的 viewBox，也不能越出键床（0..localW / 0..1 的行区间）。
   做法：用 vm 加载真实的 src/renderer/services/keyboard-props.js（不依赖 DOM），
   复用它的 project() 与 LAYOUTS 数据，逐键算四角 —— 几何只要有人改歪就立刻红。
   用法：node tools/v050_kb_check.js */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src', 'renderer', 'services', 'keyboard-props.js');
const VIEW_W = 380;
const VIEW_H = 500;

const code = fs.readFileSync(SRC, 'utf8');
const sandbox = {
  window: {},
  document: { createElementNS: () => ({ setAttribute() {}, appendChild() {} }) },
  console
};
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: SRC });

const KP = sandbox.window.MRRKeyboardProps;
let pass = 0;
const fails = [];
function ok(cond, msg) {
  if (cond) pass += 1;
  else fails.push(msg);
}
function near(a, b, eps) { return Math.abs(a - b) <= (eps || 0.01); }

if (!KP || !KP.KeyboardProps) {
  console.log('FAIL 无法加载 MRRKeyboardProps');
  process.exit(1);
}

// 1) 行的横向范围必须在键床内；紧凑布局每行还要正好铺满 localW（不留白）
for (const name of Object.keys(KP.LAYOUTS)) {
  const L = KP.LAYOUTS[name];
  for (const row of L.rows) {
    let units = 0;
    for (const k of row.keys) units += Number(k[1]) || 0;
    const rowEnd = (row.x0 || 0) * L.unit + units * L.unit;
    ok(rowEnd <= L.localW + 0.5, `${name}: 行 ${row.t0.toFixed(2)}-${row.t1.toFixed(2)} 右端 ${rowEnd} 越出键床 ${L.localW}`);
    if (name === 'compact') {
      ok(near(rowEnd, L.localW, 0.5), `${name}: 行 ${row.t0.toFixed(2)}-${row.t1.toFixed(2)} 宽度 ${rowEnd} != localW ${L.localW}`);
    }
  }
}

// 2) 逐键四角投影：不许越出 viewBox，也不许越出键床（翻转前 0..localW）
const CASES = [
  { layout: 'compact', cx: KP.LAYOUTS.compact.cx, tag: 'compact/cx214(鼠标在左)' },
  { layout: 'compact', cx: KP.LAYOUTS.compact.cxAlt, tag: 'compact/cx190(鼠标在右)' },
  { layout: 'full', cx: KP.LAYOUTS.full.cx, tag: 'full/cx190' }
];

for (const c of CASES) {
  const inst = new KP.KeyboardProps(null, null, { keyboardLayout: c.layout, showLetters: true });
  inst.KB = Object.assign({}, inst.KB, { cx: c.cx });
  inst.layout = c.layout;
  inst.KB.cx = c.cx;
  const KBd = inst.KB;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;

  for (const row of KBd.rows) {
    const tB0 = row.t0 + KBd.gapZ;
    const tF0 = row.t1 - KBd.gapZ;
    const rowH = row.t1 - row.t0;
    let lx = (row.x0 || 0) * KBd.unit;
    for (const key of row.keys) {
      const [codeName, w, , h] = key;
      if (codeName == null) { lx += w * KBd.unit; continue; }
      const span = Math.max(1, Number(h) || 1);
      let x0 = lx + KBd.gapX / 2;
      let x1 = lx + w * KBd.unit - KBd.gapX / 2;
      lx += w * KBd.unit;
      let tB = tB0;
      let tF = span > 1 ? row.t0 + rowH * span - KBd.gapZ : tF0;

      // 键床边界：键帽要在 0..localW 之内，行区间在 0..1 之内
      ok(x0 >= -0.01 && x1 <= KBd.localW + 0.01, `${c.tag}: ${codeName} 键帽越出键床 x[${x0.toFixed(2)},${x1.toFixed(2)}] localW=${KBd.localW}`);
      ok(tB >= -0.001 && tF <= 1.001, `${c.tag}: ${codeName} 越出键床 t[${tB.toFixed(3)},${tF.toFixed(3)}]`);

      if (KP.FLIP) {
        const nx0 = KBd.localW - x1;
        const ntB = 1 - tF;
        x1 = KBd.localW - x0; x0 = nx0;
        tF = 1 - tB; tB = ntB;
      }
      for (const [px, pt] of [[x0, tB], [x1, tB], [x1, tF], [x0, tF]]) {
        const p = inst.project(px, pt);
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
        ok(p.x >= 0 && p.x <= VIEW_W, `${c.tag}: ${codeName} 投影 x=${p.x.toFixed(1)} 越出 viewBox 0..${VIEW_W}`);
      }
    }
  }
  // 3) 整体留白：键盘不能贴死在边缘（至少 4px 余量），也不能窄得不像键盘
  ok(minX >= 4 && maxX <= VIEW_W - 4, `${c.tag}: 键区整体 x[${minX.toFixed(1)},${maxX.toFixed(1)}] 贴边（需 4..${VIEW_W - 4}）`);
  ok(minY >= 0 && maxY <= KBd.backY + KBd.depth + KBd.bNear + 12 + 0.01,
    `${c.tag}: 键区 y[${minY.toFixed(1)},${maxY.toFixed(1)}] 超出键盘盘面下沿`);
  console.log(`  ${c.tag}: x ${minX.toFixed(1)}..${maxX.toFixed(1)}  y ${minY.toFixed(1)}..${maxY.toFixed(1)}`);
}

// 4) 字号与缝隙在实用范围内（太小看不见、太大糊成一片）
for (const name of Object.keys(KP.LAYOUTS)) {
  const L = KP.LAYOUTS[name];
  ok(L.labelSize >= 4 && L.labelSize <= 12, `${name}: labelSize=${L.labelSize} 超范围`);
  ok(L.gapX > 0 && L.gapX < L.unit / 3, `${name}: gapX=${L.gapX} 与 unit=${L.unit} 不匹配`);
}

console.log(`\nv050_kb_check: ${pass} passed, ${fails.length} failed`);
if (fails.length) {
  fails.slice(0, 20).forEach((f) => console.log('FAIL ' + f));
  process.exit(1);
}
console.log('PASS ' + pass);   // release_check.py 靠这行计数
console.log('全部通过');
// release_check.py 用 electron.exe 跑所有回归：Electron 主进程里要主动退出，否则会挂到超时
if (process.versions && process.versions.electron) {
  try { require('electron').app.quit(); } catch (_) { /* 已在纯 node 环境 */ }
}
