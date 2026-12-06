// EPIPE 防护（与其它回归脚本一致）：管道被关掉时不要顶出 JS 错误弹窗
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6.5 窗口位置：拖动落盘 + 恢复判定（两条都来自外部用户反馈）
   用法: electron tools/v068_window_pos_check.js
   ---- 背景 ----
   ① 拖动后位置不保存：main.js 原先只挂 win.on('moved')。猫的拖动是自绘的
      （input-manager 逐帧 win.setPosition），Electron 的 will-move 只对系统手动拖动触发，
      moved 在 Windows 上同样不保证；move 则随 setPosition 必发。只监听 moved → 永远不写盘。
   ② 贴边恢复被拉回：createWindow 把 winPos 硬夹进 workArea ±4，用户故意贴边的坐标每次被改。
      改为「与任一工作区重叠 ≥60×60 就原样恢复」，否则才 clampRect 到最近屏。
   ---- 判定口径 ----
     A 源码级：两处监听、防抖 400、fsDocking 守卫、恢复分支、托盘兜底、五种语言
     B 纯函数：MIN_VISIBLE=60 与 visibleIn 边界（59 / 60 / 完全在外 / 跨屏）
     C 实测（真实 Electron 窗口）：move 随 setPosition 必发、moved 不发（钉死根因）；
       60px 贴边 setBounds 后坐标零漂移；屏外坐标被收敛回工作区内；recenter 落在中央 */
const { app, BrowserWindow, screen } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 220) : ''}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const WinUtils = require(path.join(ROOT, 'src', 'shared', 'win-utils.js'));

app.whenReady().then(async () => {
  // ---------- A. 源码级：两处改动都在，而且守卫没有丢 ----------
  const mj = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');

  check('A1: main.js 同时监听 move 与 moved，且都指向同一个处理函数',
    /win\.on\('move',\s*onWinMoved\)/.test(mj) && /win\.on\('moved',\s*onWinMoved\)/.test(mj) &&
    /function onWinMoved\(\)/.test(mj), null);

  check('A2: onWinMoved 有 fsDocking 守卫 + 400ms 防抖（躲位/回位期间的移动不写盘）',
    /function onWinMoved\(\)[\s\S]{0,200}?if \(fsDocking\) return;/.test(mj) &&
    /setTimeout\(rememberWinPos,\s*400\)/.test(mj), null);

  check('A3: rememberWinPos 写盘前比对上次坐标（没动过就不写，避免 move 空转刷盘）',
    /lastSavedPos/.test(mj) &&
    /lastSavedPos\.x === b\.x && lastSavedPos\.y === b\.y\) return;/.test(mj), null);

  check('A4: 启动恢复先判 visibleIn，可见走原样、不可见才 clampRect 到最近屏',
    /visibleIn\(saved, workAreas\(\)\)/.test(mj) && /clampRect\(saved,\s*near\)/.test(mj) &&
    !/wa\.x \+ 4,\s*Math\.min\(settings\.winPos\.x/.test(mj), null);

  check('A5: 托盘「快捷调节」挂上了放回中央的兜底（recenterWindow + i18n key）',
    /tr\('trayRecenter'\),\s*click: \(\) => recenterWindow\(\)/.test(mj) &&
    /function recenterWindow\(\)/.test(mj), null);

  const i18n = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
  const langCount = (i18n.match(/trayRecenter:\s*'/g) || []).length;
  check('A6: 五种语言都补了 trayRecenter 文案', langCount === 5, `命中 ${langCount} 处`);

  const wu = fs.readFileSync(path.join(ROOT, 'src', 'shared', 'win-utils.js'), 'utf8');
  check('A7: visibleIn 阈值提成 MIN_VISIBLE 常量并导出（40 → 60）',
    /const MIN_VISIBLE = 60;/.test(wu) && /ix >= MIN_VISIBLE && iy >= MIN_VISIBLE/.test(wu) &&
    /MIN_VISIBLE \}/.test(wu) && !/ix >= 40 && iy >= 40/.test(wu), null);

  // ---------- B. 纯函数：边界按 60 算 ----------
  check('B1: MIN_VISIBLE 导出值等于 60', WinUtils.MIN_VISIBLE === 60, String(WinUtils.MIN_VISIBLE));

  const A = { x: 0, y: 0, width: 1920, height: 1040 };
  const W = 380, H = 500;
  // 窗口贴着右边缘：屏幕内侧留多少 px
  const edge = (px) => ({ x: 1920 - px, y: 200, width: W, height: H });
  check('B2: 重叠 59px（宽）× ≥60px（高）判不可见 —— 会被收回',
    WinUtils.visibleIn(edge(59), [A]) === false, 'overlap=59');
  check('B3: 重叠 60px 判可见 —— 原样保留（用户故意贴边）',
    WinUtils.visibleIn(edge(60), [A]) === true, 'overlap=60');
  check('B4: 完全在屏外（x=2400）判不可见',
    WinUtils.visibleIn({ x: 2400, y: 100, width: W, height: H }, [A]) === false, null);
  check('B5: 竖向也按 60 判（贴底留 59px → 不可见，60px → 可见）',
    WinUtils.visibleIn({ x: 300, y: 1040 - 59, width: W, height: H }, [A]) === false &&
    WinUtils.visibleIn({ x: 300, y: 1040 - 60, width: W, height: H }, [A]) === true, null);
  // 双屏：主屏右侧还有一块，窗口落在第二块屏上必须判可见（不能因为「主屏外」就收回）
  const B2 = { x: 1920, y: 0, width: 1080, height: 1040 };
  check('B6: 跨屏场景——窗口在第二块屏上判可见（任一工作区命中即可）',
    WinUtils.visibleIn({ x: 2000, y: 100, width: W, height: H }, [A, B2]) === true, null);

  // ---------- C. 实测：真实窗口上 move / moved 的触发差异 ----------
  const win = new BrowserWindow({
    width: W, height: H, show: false, frame: false,
    resizable: false, skipTaskbar: true, webPreferences: { sandbox: true }
  });
  let nMove = 0, nMoved = 0;
  win.on('move', () => { nMove++; });
  win.on('moved', () => { nMoved++; });

  const wa = screen.getPrimaryDisplay().workArea;
  const baseX = wa.x + 200, baseY = wa.y + 100;
  win.setBounds({ x: baseX, y: baseY, width: W, height: H });
  await wait(120);
  for (let i = 1; i <= 6; i++) {
    win.setPosition(baseX + i * 20, baseY + i * 10);
    await wait(60);
  }
  await wait(200);
  check('C1: setPosition 连发 6 次 —— move 至少触发 1 次（落盘的唯一可靠信号）',
    nMove >= 1, `move=${nMove} moved=${nMoved}`);
  check('C2: 同一组 setPosition 下 moved 不触发（Windows 上旧实现收不到，这就是「拖动不保存」）',
    nMoved === 0, `moved=${nMoved}`);

  // C3：60px 贴边——按新判定是「可见」，setBounds 原样后坐标必须零漂移
  const saved60 = { x: wa.x + wa.width - 60, y: wa.y + 120, width: W, height: H };
  const keep = WinUtils.visibleIn(saved60, [wa]);
  win.setBounds(saved60);
  await wait(150);
  const got = win.getBounds();
  const drift = Math.max(Math.abs(got.x - saved60.x), Math.abs(got.y - saved60.y));
  check('C3: 60px 贴边的 winPos 判可见，setBounds 后坐标零漂移（不再被 ±4 硬夹）',
    keep === true && drift === 0, `keep=${keep} drift=${drift} got=${got.x},${got.y}`);
  // 对照：旧口径（40px 门槛）对「剩 40px」判可见，新口径判不可见 —— 阈值确实提高了
  const e40 = { x: wa.x + wa.width - 40, y: wa.y + 120, width: W, height: H };
  check('C4: 剩 40px 的贴边在新口径下判不可见（会被收敛），在旧口径下判可见（原来不收敛）',
    WinUtils.visibleIn(e40, [wa]) === false, null);

  // C5：屏外坐标经 clampRect 收敛回工作区内
  const off = { x: wa.x + wa.width + 500, y: wa.y + 40, width: W, height: H };
  const fit = WinUtils.clampRect(off, wa);
  win.setBounds(fit);
  await wait(150);
  const g2 = win.getBounds();
  check('C5: 屏外 winPos 收敛后整窗落在工作区内（右下角内缩，不出屏）',
    WinUtils.visibleIn(g2, [wa]) && g2.x + g2.width <= wa.x + wa.width && g2.y + g2.height <= wa.y + wa.height,
    `got=${g2.x},${g2.y}`);

  // C6：recenter 的算法（与 main.js recenterWindow 同一套公式）落在工作区中央 ±2px
  const cx = wa.x + Math.round((wa.width - W) / 2), cy = wa.y + Math.round((wa.height - H) / 2);
  win.setBounds({ x: cx, y: cy, width: W, height: H });
  await wait(150);
  const g3 = win.getBounds();
  check('C6: 居中公式落点误差 ≤2px，且整窗在工作区内',
    Math.abs(g3.x - cx) <= 2 && Math.abs(g3.y - cy) <= 2 && WinUtils.visibleIn(g3, [wa]),
    `want=${cx},${cy} got=${g3.x},${g3.y}`);

  win.destroy();

  const failed = results.filter((r) => !r.ok);
  console.log(`\n共 ${results.length} 项，通过 ${results.length - failed.length}，失败 ${failed.length}` +
    (failed.length ? '：' + failed.map((f) => f.name).join(' / ') : ''));
  app.exit(failed.length ? 1 : 0);
});
