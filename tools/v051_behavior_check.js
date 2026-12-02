// EPIPE 防护：输出管道被关掉时 console.log 会抛 EPIPE，把主进程错误弹窗顶出来。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.5.1 第三批③：行为数据化回归（纯 Node，不碰真实用户数据）。
   验证 behaviors/*.json 真正生效：归一化、夹取、缺省回落、路径越界、主进程读取、adapter 接线。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const Behavior = require('../src/shared/behavior-params');
const { PetPackageManager } = require('../src/main/pet-package-manager');

let pass = 0, fail = 0;
function check(name, cond, got) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + ' — ' + JSON.stringify(got)); }
}

const ROOT = path.join(__dirname, '..');

// ---------- 1. 归一化 ----------
const d = Behavior.normalize(null);
check('空输入 = 内置默认（猫包数值）',
  d.blink.everyMs[0] === 2200 && d.blink.everyMs[1] === 5400 && d.blink.durationMs === 110 &&
  d.idle.everyMs[0] === 3500 && d.groom.chance === 0.6 && d.typing.lookMs === 1600, d);

const o = Behavior.normalize({
  blink: { everyMs: [900, 1800], durationMs: 260 },
  typing: { lookMs: 800 },
  groom: { chance: 0.25 }
});
check('覆盖项生效', o.blink.everyMs[0] === 900 && o.blink.durationMs === 260 &&
  o.typing.lookMs === 800 && o.groom.chance === 0.25, o);
check('未覆盖项回落默认', o.idle.everyMs[0] === 3500 && o.typing.autoReleaseMs === 2000 &&
  o.sleep.afterMs === 300000, o);

const cl = Behavior.normalize({
  blink: { everyMs: [999999, 200], durationMs: 99999 },
  idle: { everyMs: [3, 2] },
  groom: { chance: -5, checkEveryMs: [1, 999999], durationMs: [10, 20], restMs: [-1, -2] },
  typing: { lookMs: 1, autoReleaseMs: 999999 }
});
check('区间倒序自动交换（各自先夹到安全区间）', cl.blink.everyMs[0] === 300 && cl.blink.everyMs[1] === 120000, cl.blink);
check('超上限夹住', cl.blink.durationMs === 2000 && cl.typing.autoReleaseMs === 10000, cl);
check('低于下限夹住', cl.typing.lookMs === 200 && cl.groom.chance === 0 && cl.groom.restMs[0] === 0, cl);
check('单数字当固定值', Behavior.normalize({ blink: { everyMs: 5000 } }).blink.everyMs[0] === 5000,
  Behavior.normalize({ blink: { everyMs: 5000 } }).blink.everyMs);

const dirty = Behavior.normalize({ blink: 'x', groom: { chance: '0.9', durationMs: [null, 'a'] }, idle: 5 });
check('脏数据整体回落默认', dirty.blink.everyMs[0] === 2200 && dirty.groom.chance === 0.6 &&
  dirty.groom.durationMs[0] === 3000 && dirty.idle.everyMs[0] === 3500, dirty);

for (let i = 0; i < 50; i++) {
  const p = Behavior.pick([100, 200]);
  if (p < 100 || p > 200) { check('pick 落在区间内', false, p); break; }
  if (i === 49) check('pick 落在区间内', true);
}

// ---------- 2. 主进程读文件 ----------
const pm = new PetPackageManager(path.join(os.tmpdir(), 'mr-behavior-empty-' + Date.now()));
pm.scan();
const catB = pm.readBehaviors('official.cat.default');
check('猫咪包读到自己的节奏（2200/5400/110）',
  catB.blink.everyMs[0] === 2200 && catB.blink.everyMs[1] === 5400 && catB.blink.durationMs === 110, catB);
const shibaB = pm.readBehaviors('official.shiba.default');
check('柴犬包读到狗节奏（2000/5200/120 + typing 1400）',
  shibaB.blink.everyMs[0] === 2000 && shibaB.blink.durationMs === 120 && shibaB.typing.lookMs === 1400, shibaB);
check('不存在的 id 回落默认', pm.readBehaviors('nope.nope').blink.durationMs === 110);
check('官方包全部能读到不同节奏',
  pm.readBehaviors('official.cat.default').blink.durationMs !== pm.readBehaviors('official.golden.default').blink.durationMs);

// 越界 entry：手动塞一个指向宠物目录外的 manifest
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-behavior-'));
const petDir = path.join(tmp, 'pet');
fs.mkdirSync(petDir, { recursive: true });
const secret = path.join(tmp, 'secret.json');
fs.writeFileSync(secret, JSON.stringify({ blink: { everyMs: [50, 60], durationMs: 1 } }));
pm.pets.set('rogue.pet', { manifest: { id: 'rogue.pet', behaviors: { entry: '../secret.json' } }, dir: petDir, source: 'user' });
const rogueB = pm.readBehaviors('rogue.pet');
check('行为文件指到目录外 → 用默认值（不读秘密文件）',
  rogueB.blink.everyMs[0] === 2200 && rogueB.blink.durationMs === 110, rogueB);

// 坏 JSON
fs.writeFileSync(path.join(petDir, 'behaviors.json'), '{oops');
pm.pets.set('bad.json', { manifest: { id: 'bad.json', behaviors: { entry: 'behaviors.json' } }, dir: petDir, source: 'user' });
check('坏 JSON → 默认值', pm.readBehaviors('bad.json').blink.everyMs[0] === 2200);

// 超大文件
fs.writeFileSync(path.join(petDir, 'big.json'), '{"blink":' + ' '.repeat(200 * 1024) + '}');
pm.pets.set('big.json', { manifest: { id: 'big.json', behaviors: { entry: 'big.json' } }, dir: petDir, source: 'user' });
check('超过 64KB → 默认值', pm.readBehaviors('big.json').blink.everyMs[0] === 2200);

// ---------- 3. 接线（静态） ----------
const mainSrc = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const hostSrc = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'core', 'pet-host.js'), 'utf8');
const htmlSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
check('PET_LOAD 带 behaviors（至少 5 处）', (mainSrc.match(/behaviors: petBehaviors/g) || []).length >= 5,
  (mainSrc.match(/behaviors: petBehaviors/g) || []).length);
check('pet-host 把 behaviors 透传给 adapter', /context: \{ host: this, behaviors/.test(hostSrc));
check('index.html 先加载 behavior-params', htmlSrc.indexOf('src/shared/behavior-params.js') > 0 &&
  htmlSrc.indexOf('src/shared/behavior-params.js') < htmlSrc.indexOf('cat-adapter.js'));

const adapters = ['cat/cat-adapter.js', 'corgi/corgi-adapter.js', 'feline/feline-adapter.js']
  .map((f) => fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'adapters', f), 'utf8'));
check('三个 adapter 都接了 MRRBehavior', adapters.every((s) => /window\.MRRBehavior/.test(s)));
check('三个 adapter 都用数据里的 blink/groom/typing',
  adapters.every((s) => /B\.blink\.durationMs/.test(s) || /B\.blink/.test(s)) &&
  adapters[0].includes('B.groom.chance') && adapters[2].includes('B.groom.chance'), 'groom');
check('旧硬编码不再残留',
  !/2200 \+ Math\.random\(\) \* 3200/.test(adapters.join('\n')) &&
  !/Math\.random\(\) < 0\.6\) startGroom/.test(adapters.join('\n')),
  'hardcoded');

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* 尽力清理 */ }
console.log(`v051_behavior_check: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
