// EPIPE 防护（同其它 check 脚本）
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.4.4 B 级（KuroCat 差距清单）静态契约测试：B8 情绪系统 / B9 宠物包热重载。
   B7（65%/108 双键盘布局）按计划单独立项，不在这套里。
   用法：electron tools/v047_check.js  */
const { app } = require('electron');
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

app.whenReady().then(() => {
  const mj = read('main.js');
  const idx = read('index.html');
  const cat = read('src/renderer/adapters/cat/cat-adapter.js');
  const ppm = read('src/main/pet-package-manager.js');
  const pkg = JSON.parse(read('package.json'));
  const rc = read('tools/release_check.py');

  // ---- B8：情绪系统（呼噜 / 打盹 / 起床气 / 脸红） ----
  check('B8-1 四个情绪量 + 三个截止时间 + 摸头计数都在适配器里',
    /let purrAmt = 0, dozeAmt = 0, grumpyAmt = 0, blushAmt = 0;/.test(cat) &&
    /let purrUntil = 0, grumpyUntil = 0, blushUntil = 0;/.test(cat) &&
    /let petTouches = 0, lastTouchAt = 0;/.test(cat), null);
  check('B8-2 呼噜：连摸 3 次起、6 秒；中断 1.8 秒重新计数',
    /petTouches >= 3\) purrUntil = now \+ 6000/.test(cat) && /now - lastTouchAt > 1800/.test(cat), null);
  check('B8-3 脸红：连摸 5 次起、3.5 秒',
    /petTouches >= 5\) blushUntil = now \+ 3500/.test(cat), null);
  check('B8-4 摸头真触达计数（摸头分支里调 noteTouch）',
    /function noteTouch\(now\)/.test(cat) && /earTwitch = 12;\s*\n\s*noteTouch\(now\);/.test(cat), null);
  check('B8-5 打盹：静止 40 秒且没睡着才触发',
    /\(!sleeping && now - lastActivity > 40000\)/.test(cat), null);
  check('B8-6 四个量都走指数平滑，不会硬切',
    /purrAmt \+= \(\(now < purrUntil \? 1 : 0\) - purrAmt\)/.test(cat) &&
    /dozeAmt \+= /.test(cat) && /grumpyAmt \+= /.test(cat) && /blushAmt \+= /.test(cat), null);
  check('B8-7 眼睛：打盹半闭 / 呼噜眯 / 起床气压眼，都并进 targetBlink',
    /dozeAmt \* 0\.72/.test(cat) && /purrAmt \* 0\.32/.test(cat) && /grumpyAmt \* 0\.55/.test(cat), null);
  check('B8-8 打盹时头沉 5px', /dozeAmt \* 5/.test(cat), null);
  check('B8-9 呼噜摇尾巴、起床气抖耳朵',
    /if \(purrAmt > 0\.02\) tailWag \+= Math\.sin\(now \/ 260\) \* 2\.4 \* purrAmt/.test(cat) &&
    /if \(grumpyAmt > 0\.02\) earTwitch \+= Math\.sin\(now \/ 60\)/.test(cat), null);
  check('B8-10 起床气只由「被吵醒」触发（滚轮 / 鼠标靠近），摸起来不算',
    /function wakeUp\(grumpy\)/.test(cat) && /if \(grumpy\) grumpyUntil = performance\.now\(\) \+ 2600/.test(cat) &&
    (cat.match(/wakeUp\(true\)/g) || []).length >= 2, null);
  check('B8-11 醒来立刻重置闲置计时，不会马上又打盹',
    /lastActivity = performance\.now\(\);\s*\/\/ 醒来就算「刚被碰过」/.test(cat), null);
  check('B8-12 脸红是独立 SVG 图层（两颊两个椭圆，默认透明）',
    /<g id="blush" opacity="0">[\s\S]{0,220}<ellipse cx="266" cy="212"[\s\S]{0,120}<ellipse cx="414" cy="212"/.test(idx), null);
  check('B8-13 脸红浓度跟 blushAmt 联动且不过冲（上限 0.55）',
    /blush\.setAttribute\('opacity', \(blushAmt \* 0\.55\)/.test(cat), null);
  check('B8-14 离屏调试钩子 mood() 可点火四种情绪',
    /mood: \(kind\) => \{/.test(cat) && /if \(kind === 'purr'\)/.test(cat) && /if \(kind === 'doze'\)/.test(cat), null);

  // ---- B9：宠物包热重载 ----
  check('B9-1 包管理器有 startWatch / stopWatch',
    /startWatch\(onChange\)/.test(ppm) && /stopWatch\(\) \{/.test(ppm) &&
    /module\.exports = \{ PetPackageManager \}/.test(ppm), null);
  check('B9-2 监听内置宠物目录、递归、600ms 防抖',
    /fs\.watch\(BUILTIN_DIR, \{ recursive: true \}/.test(ppm) && /\}, 600\);/.test(ppm), null);
  check('B9-3 监听失效就静默关掉，不影响使用',
    /this\._watch\.on\('error'[\s\S]{0,160}this\.stopWatch\(\)/.test(ppm), null);
  check('B9-4 主进程 reloadPetsFromDisk 走「整目录重扫」',
    /function reloadPetsFromDisk\(\) \{[\s\S]{0,240}petManager\.scan\(\)/.test(mj), null);
  check('B9-5 当前宠物还能用就原地重装，带 hotReload 标记',
    /win\.webContents\.send\(CH\.PET_LOAD, \{[\s\S]{0,160}hotReload: true/.test(mj), null);
  check('B9-6 当前宠物被删 / 校验失败才切到别的',
    /if \(!petManager\.pets\.has\(beforeId\) && petManager\.activeId\) switchPet\(petManager\.activeId\)/.test(mj), null);
  check('B9-7 只有列表变了才广播 + 刷新托盘',
    /if \(listChanged\) \{ broadcastPet\(\{ hotReload: true \}\); refreshTrayMenu\(\); \}/.test(mj), null);
  check('B9-8 启动时挂上监听', /petManager\.startWatch\(reloadPetsFromDisk\)/.test(mj), null);

  // ---- 版本与收口 ----
  check('I1 版本号不低于 0.4.4',
    (function () { const [a, b, c] = pkg.version.split('.').map(Number);
      return a > 0 || b > 4 || (b === 4 && c >= 4); })(), pkg.version);
  check('I2 release_check 已挂 v047', /v047_check/.test(rc), null);

  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  app.exit(fail ? 1 : 0);
});
