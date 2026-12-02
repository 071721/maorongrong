// EPIPE 防护：输出管道被关掉时 console.log 会抛 EPIPE，把主进程错误弹窗顶出来；
// 测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
#!/usr/bin/env node
'use strict';
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6 第一批第 4 条回归：更新器事务中断后能真恢复。
   纯 Node（updater.js 不依赖 Electron），在 %TEMP% 里造假的 app 目录演练四种现场：
   A 崩在 replace（目录已被搬走、新内容写了一半）→ 必须退回旧版
   B 崩在 begin（什么都没动）→ 旧版原样保留
   C 已 commit（新版写完，只差删备份）→ 不许回滚，只清理
   D 正常更新 → 内容正确 + 事务目录清干净
   用法：node tools/v051_updater_recover_check.js */
const fs = require('fs');
const os = require('os');
const path = require('path');
const up = require('../src/main/updater.js');

let pass = 0, fail = 0;
function check(name, cond, got) {
  if (cond) { pass++; console.log('PASS ' + name); }
  else { fail++; console.log('FAIL ' + name + ' — ' + JSON.stringify(got)); }
}
const rd = (p) => fs.readFileSync(p, 'utf8');
const ex = (p) => fs.existsSync(p);

function mkApp(root, { srcJs, petsJson, mainJs }) {
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.mkdirSync(path.join(root, 'pets', 'cat'), { recursive: true });
  fs.writeFileSync(path.join(root, 'main.js'), mainJs);
  fs.writeFileSync(path.join(root, 'src', 'old.js'), srcJs);
  fs.writeFileSync(path.join(root, 'pets', 'cat', 'manifest.json'), petsJson);
}

function mkSrc(root, { srcJs, petsJson, mainJs, extra }) {
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });
  fs.mkdirSync(path.join(root, 'pets', 'cat'), { recursive: true });
  fs.writeFileSync(path.join(root, 'main.js'), mainJs);
  fs.writeFileSync(path.join(root, 'src', 'old.js'), srcJs);
  fs.writeFileSync(path.join(root, 'pets', 'cat', 'manifest.json'), petsJson);
  if (extra) fs.writeFileSync(path.join(root, 'src', 'extra.js'), extra);
}

function tmp(tag) {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'mr-upd-' + tag + '-'));
}

// ---------- A：崩在 replace ----------
(function scenarioA() {
  const base = tmp('A');
  const app = path.join(base, 'app');
  const src = path.join(base, 'new');
  mkApp(app, { srcJs: 'OLD-SRC', petsJson: 'OLD-PETS', mainJs: 'OLD-MAIN' });
  mkSrc(src, { srcJs: 'NEW-SRC', petsJson: 'NEW-PETS', mainJs: 'NEW-MAIN', extra: 'NEW-EXTRA' });

  const tx = path.join(app, up.TX_PREFIX + '1111-' + process.pid);
  fs.mkdirSync(path.join(tx, 'files'), { recursive: true });
  fs.mkdirSync(path.join(tx, 'dirs'), { recursive: true });
  const files = [{ name: 'main.js', existed: true }];
  const dirs = [{ dir: 'src', existed: true }, { dir: 'pets', existed: true }];
  fs.copyFileSync(path.join(app, 'main.js'), path.join(tx, 'files', 'main.js'));
  fs.renameSync(path.join(app, 'src'), path.join(tx, 'dirs', 'src'));
  fs.renameSync(path.join(app, 'pets'), path.join(tx, 'dirs', 'pets'));
  fs.writeFileSync(path.join(tx, 'tx.json'), JSON.stringify({ v: 1, phase: 'replace', files, dirs }));
  // 新内容只写了一半：main.js 换了、src 只有 old.js、pets 还没写
  fs.copyFileSync(path.join(src, 'main.js'), path.join(app, 'main.js'));
  fs.mkdirSync(path.join(app, 'src'));
  fs.copyFileSync(path.join(src, 'src', 'old.js'), path.join(app, 'src', 'old.js'));

  up.recoverStale(app);
  check('A main.js 退回旧版', rd(path.join(app, 'main.js')) === 'OLD-MAIN', rd(path.join(app, 'main.js')));
  check('A src 退回旧版', rd(path.join(app, 'src', 'old.js')) === 'OLD-SRC', rd(path.join(app, 'src', 'old.js')));
  check('A 新版多出来的文件被清掉', !ex(path.join(app, 'src', 'extra.js')));
  check('A pets 退回旧版', rd(path.join(app, 'pets', 'cat', 'manifest.json')) === 'OLD-PETS');
  check('A 事务目录已清理', !ex(tx));
  check('A 留了恢复日志', ex(path.join(app, 'update-recovered.log')));
  fs.rmSync(base, { recursive: true, force: true });
})();

// ---------- B：崩在 begin ----------
(function scenarioB() {
  const base = tmp('B');
  const app = path.join(base, 'app');
  mkApp(app, { srcJs: 'OLD-SRC', petsJson: 'OLD-PETS', mainJs: 'OLD-MAIN' });
  const tx = path.join(app, up.TX_PREFIX + '2222-' + process.pid);
  fs.mkdirSync(path.join(tx, 'files'), { recursive: true });
  fs.mkdirSync(path.join(tx, 'dirs'), { recursive: true });
  fs.writeFileSync(path.join(tx, 'tx.json'), JSON.stringify({
    v: 1, phase: 'begin',
    files: [{ name: 'main.js', existed: true }],
    dirs: [{ dir: 'src', existed: true }, { dir: 'pets', existed: true }]
  }));
  up.recoverStale(app);
  check('B 源码原样保留', rd(path.join(app, 'src', 'old.js')) === 'OLD-SRC');
  check('B 宠物包原样保留', rd(path.join(app, 'pets', 'cat', 'manifest.json')) === 'OLD-PETS');
  check('B 事务目录已清理', !ex(tx));
  fs.rmSync(base, { recursive: true, force: true });
})();

// ---------- C：已 commit ----------
(function scenarioC() {
  const base = tmp('C');
  const app = path.join(base, 'app');
  const src = path.join(base, 'new');
  mkApp(app, { srcJs: 'OLD-SRC', petsJson: 'OLD-PETS', mainJs: 'OLD-MAIN' });
  mkSrc(src, { srcJs: 'NEW-SRC', petsJson: 'NEW-PETS', mainJs: 'NEW-MAIN' });
  // 模拟「新版已全部写完、journal 已 commit，只差删备份」
  fs.writeFileSync(path.join(app, 'main.js'), 'NEW-MAIN');
  fs.rmSync(path.join(app, 'src'), { recursive: true, force: true });
  mkSrc(path.join(base, 'x'), { srcJs: 'NEW-SRC', petsJson: 'NEW-PETS', mainJs: 'NEW-MAIN' });
  fs.copyFileSync(path.join(base, 'x', 'src', 'old.js'), path.join(base, 'tmpjs'));
  fs.mkdirSync(path.join(app, 'src'));
  fs.renameSync(path.join(base, 'tmpjs'), path.join(app, 'src', 'old.js'));
  const tx = path.join(app, up.TX_PREFIX + '3333-' + process.pid);
  fs.mkdirSync(path.join(tx, 'dirs', 'src'), { recursive: true });
  fs.copyFileSync(path.join(base, 'x', 'src', 'old.js'), path.join(tx, 'dirs', 'src', 'old.js'));  // 备份里是旧内容占位
  fs.writeFileSync(path.join(tx, 'tx.json'), JSON.stringify({
    v: 1, phase: 'commit', files: [], dirs: [{ dir: 'src', existed: true }]
  }));
  up.recoverStale(app);
  check('C 已提交的新版没被回滚', rd(path.join(app, 'main.js')) === 'NEW-MAIN');
  check('C 事务目录已清理', !ex(tx));
  fs.rmSync(base, { recursive: true, force: true });
})();

// ---------- D：正常更新 ----------
(function scenarioD() {
  const base = tmp('D');
  const app = path.join(base, 'app');
  const src = path.join(base, 'new');
  mkApp(app, { srcJs: 'OLD-SRC', petsJson: 'OLD-PETS', mainJs: 'OLD-MAIN' });
  mkSrc(src, { srcJs: 'NEW-SRC', petsJson: 'NEW-PETS', mainJs: 'NEW-MAIN', extra: 'NEW-EXTRA' });
  up.applyUpdate(src, app);
  check('D 新 main.js 已装上', rd(path.join(app, 'main.js')) === 'NEW-MAIN');
  check('D 新 src 已装上（含新增文件）', rd(path.join(app, 'src', 'old.js')) === 'NEW-SRC' && ex(path.join(app, 'src', 'extra.js')));
  check('D 新宠物包已装上', rd(path.join(app, 'pets', 'cat', 'manifest.json')) === 'NEW-PETS');
  const leftovers = fs.readdirSync(app).filter((n) => n.startsWith(up.TX_PREFIX));
  check('D 事务目录清干净', leftovers.length === 0, leftovers);
  fs.rmSync(base, { recursive: true, force: true });
})();

console.log(`v051_updater_recover_check: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

