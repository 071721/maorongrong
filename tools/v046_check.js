// EPIPE 防护（同其它 check 脚本）
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.4.3 A 级静态契约测试（KuroCat 差距清单 A 级 6 项 + 本轮两个修复）。
   A1 OBS 免抠像透明源 · A2 密码框自动遮蔽 · A3 托盘快速调节
   A4 无级缩放 20%~150% · A5 游戏自动降帧 · A6 鼠标三键气泡
   另含：白爪趾垫分开、悬停透明不再卡住。
   用法：electron tools/v046_check.js  */
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
app.disableHardwareAcceleration();

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
let pass = 0, fail = 0;
function check(name, cond, got) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + ' — ' + JSON.stringify(got)); }
}

app.whenReady().then(() => {
  const mj = read('main.js');
  const html = read('settings.html');
  const sj = read('settings.js');
  const idx = read('index.html');
  const ph = read('src/renderer/core/pet-host.js');
  const sched = read('src/renderer/core/animation-scheduler.js');
  const et = read('src/shared/event-types.js');
  const def = read('src/shared/defaults.js');
  const pkg = JSON.parse(read('package.json'));
  const rc = read('tools/release_check.py');
  const I18N = require(path.join(ROOT, 'i18n.js'));
  const LANGS = Object.keys(I18N.dict);
  const hasAll = (key) => LANGS.every((l) => {
    const d = I18N.dict[l];
    return d && d.t && typeof d.t[key] === 'string' && d.t[key].length > 0;
  });

  // ---- A1：OBS 免抠像透明源 ----
  check('A1-1 obs-source 模块存在且导出 ObsSource / PAGE_HTML',
    exists('src/main/obs-source.js') && /module\.exports = \{ ObsSource, PAGE_HTML \}/.test(read('src/main/obs-source.js')), null);
  check('A1-2 只监听本机 127.0.0.1',
    /listen\(this\.port, '127\.0\.0\.1'\)/.test(read('src/main/obs-source.js')), null);
  check('A1-3 页面按 /frame.png 轮询取帧',
    /img\.src = '\/frame\.png\?t='/.test(read('src/main/obs-source.js')), null);
  check('A1-4 主进程用 capturePage().toPNG() 抓带 alpha 的帧',
    /capturePage\(\)[\s\S]{0,120}toPNG\(\)/.test(mj), null);
  check('A1-5 开关或端口变化会重启服务',
    /prev\.obsSource !== settings\.obsSource \|\| prev\.obsPort !== settings\.obsPort/.test(mj) && /function syncObsSource/.test(mj), null);
  check('A1-6 默认关闭、端口 27421、端口在白名单范围里',
    /obsSource: false, obsPort: 27421/.test(def) && /obsPort: \[1024, 65535\]/.test(mj), null);
  check('A1-7 设置页有开关、端口输入与本机地址提示',
    /id="obsSource"/.test(html) && /id="obsPort"/.test(html) && /id="obsUrl"/.test(html), null);
  check('A1-8 五语 obsSource / obsPort / obsSourceHint 齐全',
    hasAll('obsSource') && hasAll('obsPort') && hasAll('obsSourceHint'), null);

  // ---- A2：密码框自动遮蔽 ----
  check('A2-1 secure-watch 模块存在，采样前台窗口标题',
    exists('src/main/secure-watch.js') && /GetWindowText/.test(read('src/main/secure-watch.js')), null);
  check('A2-2 关键词与密码管理器进程白名单',
    /password[\s\S]{0,400}1password/.test(read('src/main/secure-watch.js')) && /keepass\.exe/.test(read('src/main/secure-watch.js')), null);
  check('A2-3 状态变化经事件总线发 TYPE.SECURE',
    /eventBus\.emit\(TYPE\.SECURE, \{ on: !!on \}/.test(mj), null);
  check('A2-4 事件类型里注册 runtime.secure',
    /SECURE: 'runtime\.secure'/.test(et), null);
  check('A2-5 渲染层按 payload.on 切 body.secure',
    /classList\.toggle\('secure', on\)/.test(ph), null);
  check('A2-6 关闭开关会摘掉 secure，不留残余',
    /if \(!this\.settings\.autoBlind\) document\.body\.classList\.remove\('secure'\)/.test(ph), null);
  check('A2-7 遮蔽样式是整体淡出且带小锁',
    /body\.secure \.pet-stage > svg \{ opacity: \.12 !important/.test(idx) && /id="secure-badge"/.test(idx), null);
  check('A2-8 默认关闭（不打扰）+ 设置页开关 + 五语文案',
    /autoBlind: false/.test(def) && /id="autoBlind"/.test(html) && hasAll('autoBlind') && hasAll('autoBlindHint'), null);

  // ---- A3：托盘快速调节 ----
  check('A3-1 托盘有「快速调节」子菜单',
    /tr\('trayQuick'\)[\s\S]{0,2000}tr\('trayBigger'\)/.test(mj), null);
  check('A3-2 大小 ±10% 且夹在 20~150',
    /catSize: Math\.min\(150, \(Number\(settings\.catSize\) \|\| 100\) \+ 10\)/.test(mj) &&
    /catSize: Math\.max\(20, \(Number\(settings\.catSize\) \|\| 100\) - 10\)/.test(mj), null);
  check('A3-3 透明度 ±10% 且夹在 25~100',
    /opacity: Math\.min\(100, \(Number\(settings\.opacity\) \|\| 100\) \+ 10\)/.test(mj) &&
    /opacity: Math\.max\(25, \(Number\(settings\.opacity\) \|\| 100\) - 10\)/.test(mj), null);
  check('A3-4 键声 / 悬停也进托盘，五语文案齐全',
    /on\(settings\.keySound, tr\('traySound'\)\)/.test(mj) && /on\(settings\.hoverFade, tr\('trayHover'\)\)/.test(mj) &&
    hasAll('trayQuick') && hasAll('trayBigger') && hasAll('traySmaller') && hasAll('traySizeReset') &&
    hasAll('trayMoreSolid') && hasAll('trayMoreClear') && hasAll('traySound') && hasAll('trayHover'), null);

  // ---- A4：无级缩放 20%~150% ----
  check('A4-1 设置页滑杆 20~150',
    /id="catSize" min="20" max="150"/.test(html), null);
  check('A4-2 settings.js 回填也夹在 20~150',
    /Math\.max\(20, Math\.min\(150, Number\(s\.catSize/.test(sj), null);
  check('A4-3 主进程白名单 catSize: [20, 150]',
    /catSize: \[20, 150\]/.test(mj), null);
  check('A4-4 窗口缩放系数 0.2~1.5',
    /Math\.max\(0\.2, Math\.min\(1\.5, Number\(settings\.catSize/.test(mj), null);

  // ---- A5：游戏自动降帧 ----
  check('A5-1 事件类型里有 runtime.frame-rate',
    /FRAME_RATE: 'runtime\.frame-rate'/.test(et), null);
  check('A5-2 调度器有 setFpsLimit，跳帧不丢 dt',
    /setFpsLimit\(/.test(sched) && /_tick/.test(sched), null);
  check('A5-3 全屏进入/退出都同步帧率',
    /fsFullscreen = true;[\s\S]{0,80}syncFrameRate\(\)/.test(mj) &&
    /fsFullscreen = false;[\s\S]{0,80}syncFrameRate\(\)/.test(mj), null);
  check('A5-4 降帧值 30fps，默认开启',
    /applyFrameRate\(\(!!fsFullscreen && !!settings\.gameLowFps\) ?\? 30 : 0\)/.test(mj) && /gameLowFps: true/.test(def), null);
  check('A5-5 渲染层收到 FRAME_RATE 就设上限',
    /scheduler\.setFpsLimit\(/.test(ph), null);
  check('A5-6 设置页开关 + 五语文案',
    /id="gameLowFps"/.test(html) && hasAll('gameLowFps') && hasAll('gameLowFpsHint'), null);

  // ---- A6：鼠标三键气泡 ----
  check('A6-1 index.html 有气泡层与三色类',
    /<div id="bubbles">/.test(idx) && /\.b-left \{ background: #4a90e2; \}/.test(idx) &&
    /\.b-middle \{ background: #f2c14e;/.test(idx) && /\.b-right \{ background: #e2724a; \}/.test(idx), null);
  check('A6-2 pet-host 有 _spawnBubble，1 秒消失、最多留 6 个',
    /_spawnBubble\(button\)/.test(ph) && /1000/.test(ph) && /length > 6/.test(ph), null);
  check('A6-3 MOUSE_BUTTON 分支会调它（仅按下时）',
    /MOUSE_BUTTON[\s\S]{0,900}_spawnBubble\(/.test(ph), null);
  check('A6-4 默认关闭 + 设置页开关 + 五语文案',
    /clickBubble: false/.test(def) && /id="clickBubble"/.test(html) && hasAll('clickBubble') && hasAll('clickBubbleHint'), null);
  check('A6-5 气泡层不拦鼠标事件',
    /#bubbles \{ position: absolute; inset: 0; pointer-events: none; \}/.test(idx), null);

  // ---- 白爪：四个趾垫紧凑成猫爪（参考用户实拍） ----
  const pawBlock = (html.match(/p-paws-svg[\s\S]{0,900}?<\/svg>/) || [''])[0];
  const toeCx = [...pawBlock.matchAll(/cx="(\d+(?:\.\d+)?)" cy="(\d+(?:\.\d+)?)" rx="4\.25"/g)]
    .map((m) => Number(m[1]));
  check('W1 白爪是独立的四趾（不是粘在一起的三圆点）', toeCx.length === 4, toeCx);
  check('W2 趾垫够粗、趾心间距 8.8~9.6（缝隙只剩一条白线，紧凑不散）',
    toeCx.length === 4 && toeCx.slice(1).every((x, i) => (x - toeCx[i]) >= 8.8 && (x - toeCx[i]) <= 9.6)
    && /rx="4\.25" ry="4\.5"/.test(pawBlock), toeCx);
  check('W3 外侧两趾朝外张开、掌垫居中在下',
    /rotate\(-35 8\.6 19\.4\)/.test(pawBlock) && /rotate\(35 36\.4 19\.4\)/.test(pawBlock) &&
    /cx="22\.5" cy="30\.4" rx="8\.6" ry="6\.6"/.test(pawBlock), null);

  // ---- 悬停透明不再卡住 ----
  check('H1 :hover 只作用在图形上，窗口空白不算悬停',
    /body\.pet-hover \.pet-stage > svg \{[^}]*pointer-events: none;/.test(idx) &&
    /body\.pet-hover \.pet-stage > svg > \* \{ pointer-events: auto; \}/.test(idx), null);
  check('H2 pointerleave / blur 兜底强制拉回不透明',
    /body\.pet-hover-off \.pet-stage > svg \{ opacity: 1 !important/.test(idx) && /_guardHover\(\)/.test(ph), null);
  check('H3 兜底监听含 pointerleave 与 blur',
    /addEventListener\('pointerleave'[\s\S]{0,300}addEventListener\('blur'/.test(ph), null);

  // ---- 版本与收口 ----
  check('I1 版本号已是 0.4.x（A 级那版往后不再锁死）',
    /^0\.[4-9]\.\d+$/.test(pkg.version), pkg.version);
  check('I2 release_check 已挂 v046', /v046_check/.test(rc), null);

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  app.exit(fail ? 1 : 0);
});
