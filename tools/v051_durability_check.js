// EPIPE 防护：输出管道被关掉时 console.log 会抛 EPIPE，把主进程错误弹窗顶出来；
// 测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.5.1 第二批第 3/4 条回归：installed-pets 原子写 + 崩溃分级。
   纯 Node，不碰真实用户数据：宠物登记写到临时目录，写失败靠临时替换 fs.renameSync 模拟。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PetPackageManager } = require('../src/main/pet-package-manager');
const CrashPolicy = require('../src/main/crash-policy');

let pass = 0, fail = 0;
function check(name, cond, got) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + ' — ' + JSON.stringify(got)); }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-durable-'));
const userData = path.join(tmp, 'user');

// ---------- 一、installed-pets 原子写 ----------
const pm = new PetPackageManager(userData);
pm.installed = { schemaVersion: 1, activePetId: 'official.cat.default', installed: [] };
check('首次写盘成功', pm.saveInstalled() === true);
check('文件已生成', fs.existsSync(pm.installedFile));
check('没有留下 .tmp', !fs.existsSync(pm.installedFile + '.tmp'));
const onDisk = JSON.parse(fs.readFileSync(pm.installedFile, 'utf8'));
check('内容与内存一致', onDisk.activePetId === 'official.cat.default');

pm.installed.installed = [{ id: 'official.cat.default', version: '1.0.0', source: 'builtin' }];
check('再次写盘成功', pm.saveInstalled() === true);
check('第二次内容也一致',
  JSON.parse(fs.readFileSync(pm.installedFile, 'utf8')).installed.length === 1, null);

// 模拟「写到一半崩了」：rename 抛错
const realRename = fs.renameSync;
fs.renameSync = () => { const e = new Error('boom'); e.code = 'EIO'; throw e; };
let failedOk = false;
try { failedOk = pm.saveInstalled() === false; } finally { fs.renameSync = realRename; }
check('写失败返回 false（不再假装成功）', failedOk);
check('写失败后旧文件原封不动',
  JSON.parse(fs.readFileSync(pm.installedFile, 'utf8')).installed.length === 1, null);
check('写失败后 .tmp 被清掉', !fs.existsSync(pm.installedFile + '.tmp'));

// ---------- 二、崩溃分级 ----------
const now = 1700000000000;
const fresh = (e, stamps, t) => CrashPolicy.classify(e, stamps, t || now);

let r = fresh(new Error('普通异常'), []);
check('单次普通异常 = recoverable', r.level === 'recoverable' && r.stamps.length === 1, r.level);

let stamps = [];
let level = 'recoverable';
for (let i = 0; i < CrashPolicy.LIMIT; i++) {
  const x = fresh(new Error('第 ' + (i + 1) + ' 次'), stamps, now + i * 1000);
  stamps = x.stamps;
  level = x.level;
}
check('10 分钟内第 5 次 = repeat', level === 'repeat' && stamps.length === CrashPolicy.LIMIT, { level, n: stamps.length });

const enomem = new Error('out of memory'); enomem.code = 'ENOMEM';
r = fresh(enomem, []);
check('内存耗尽 = fatal', r.level === 'fatal', r.level);
const enospc = new Error('no space'); enospc.code = 'ENOSPC';
check('磁盘满 = fatal', fresh(enospc, []).level === 'fatal');
const eio = new Error('io'); eio.code = 'EIO';
check('I/O 错 = fatal', fresh(eio, []).level === 'fatal');
const so = new RangeError('Maximum call stack size exceeded');
check('栈溢出 = fatal', fresh(so, []).level === 'fatal');

// 窗口滚动：老记录过期后不算「反复」
stamps = [now - CrashPolicy.WINDOW_MS - 60000, now - CrashPolicy.WINDOW_MS - 30000];
r = fresh(new Error('新窗口'), stamps, now);
check('过期记录被丢掉，重新算 recoverable', r.level === 'recoverable' && r.stamps.length === 1, { level: r.level, n: r.stamps.length });

// 非错误对象（Promise reject 出去的值）也要能处理
r = fresh('字符串拒绝', []);
check('非 Error 的 rejection 不崩（recoverable）', r.level === 'recoverable', r.level);

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* 清理尽力 */ }
console.log(`v051_durability_check: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

