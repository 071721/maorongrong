'use strict';
/* 执行清单第 3 条：应用退出后由独立进程完成更新。
   由 main.js 用 Electron 运行时以 ELECTRON_RUN_AS_NODE=1 拉起，跑的是纯 Node 代码。
   只覆盖 resources/app 下的源码，保留 node_modules 与用户设置（%APPDATA% 不在 app 目录里）。
   --no-restart 1 仅供回归测试使用，正式更新绝不传。

   v0.6 修复（P1-1）：
   ① 事务化：所有被覆盖的东西先进 .update-tx-<ts>/ 备份，全部成功才删备份，
      任一步失败就整体回滚（根目录文件 + src/pets/assets 三个目录）；
      不再出现"先替换成功的目录旧备份已删、后面的目录失败却回不去"。
   ② waitForExit 的返回值必须检查：旧进程 15 秒没退出就拒绝更新（返回码 2），
      绝不在旧程序还在跑的时候往上覆盖文件。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const BuildInfo = require('../shared/build-info');

const APP_DIRS = ['src', 'pets', 'assets'];
const TX_PREFIX = '.update-tx-';
const LEGACY_BAK = '.-update-backup';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (key && key.startsWith('--')) args[key.slice(2)] = argv[++i] || '';
  }
  return args;
}

function waitForExit(pid, timeoutMs) {
  const num = Number(pid);
  if (!Number.isInteger(num) || num <= 0) return true;
  const deadline = Date.now() + (timeoutMs || 15000);
  while (Date.now() < deadline) {
    try { process.kill(num, 0); } catch (e) { return true; }
    const spin = Date.now() + 150;
    while (Date.now() < spin) { /* 同步等待，避免子进程抢跑 */ }
  }
  return false;
}

function extract(zip, dest) {
  fs.mkdirSync(dest, { recursive: true });
  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  const systemTar = path.join(sysRoot, 'System32', 'tar.exe');
  let r = fs.existsSync(systemTar)
    ? spawnSync(systemTar, ['-xf', zip, '-C', dest], { encoding: 'utf8', timeout: 300000 })
    : spawnSync('tar', ['-xf', zip, '-C', dest], { encoding: 'utf8', timeout: 300000 });
  if (r.error || r.status !== 0) {
    // Win10 之前没有系统 tar，退回 PowerShell（同样不落脚本文件）
    const ps = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const q = (s) => String(s).replace(/'/g, "''");
    const cmd = "$ErrorActionPreference='Stop'; Expand-Archive -LiteralPath '" +
      q(zip) + "' -DestinationPath '" + q(dest) + "' -Force";
    r = spawnSync(ps, ['-NoProfile', '-NonInteractive', '-Command', cmd],
      { encoding: 'utf8', timeout: 300000 });
  }
  if (r.error || r.status !== 0) {
    throw new Error('extract failed: ' + String(r.stderr || r.stdout || r.error || '').slice(-600));
  }
  return dest;
}

function copyDir(src, dst, exclude) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (exclude && exclude.has(entry.name)) continue;
    const from = path.join(src, entry.name);
    const to = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(from, to, exclude);
    else fs.copyFileSync(from, to);
  }
}

/* 备份/回滚都走「临时名 + rename」：copyFileSync 写到一半被断电会留下半截文件，
   直接落到正式名就会被下次恢复当成有效备份。rename 成功才代表内容完整。 */
function copyFileAtomic(from, to) {
  const tmp = to + '.mr-tmp';
  fs.copyFileSync(from, tmp);
  fs.renameSync(tmp, to);
}

/* 事务日志写在各 .update-tx- 目录下的 tx.json。phase 三态：
   begin   → 计划与备份阶段（还没动新内容）
   replace → 备份已就位、正在写新内容（**这一步崩了必须回滚**）
   commit  → 新内容全部写完，只等着删备份 */
function writeJournal(txRoot, data) {
  const file = path.join(txRoot, 'tx.json');
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function readJournal(txRoot) {
  try { return JSON.parse(fs.readFileSync(path.join(txRoot, 'tx.json'), 'utf8')); } catch (_) { return null; }
}

/* 按日志把没提交的事务退回去：目录从 dirs/ 搬回、文件从 files/ 拷回，
   原本不存在的（existed=false）删掉。返回错误列表，空数组=恢复干净。 */
function recoverTx(txRoot, appDir, j) {
  const errors = [];
  const bakFiles = path.join(txRoot, 'files');
  const bakDirs = path.join(txRoot, 'dirs');
  for (const item of (j && j.dirs) || []) {
    const live = path.join(appDir, item.dir);
    const bak = path.join(bakDirs, item.dir);
    try {
      if (fs.existsSync(bak)) {
        if (fs.existsSync(live)) fs.rmSync(live, { recursive: true, force: true });
        fs.renameSync(bak, live);
      } else if (!item.existed && fs.existsSync(live)) {
        // 这只宠物/目录是新版才有的，旧版本来没有 → 删掉
        fs.rmSync(live, { recursive: true, force: true });
      }
    } catch (e) { errors.push('dir ' + item.dir + ': ' + (e && e.message || e)); }
  }
  for (const item of (j && j.files) || []) {
    const live = path.join(appDir, item.name);
    const bak = path.join(bakFiles, item.name);
    const bakTmp = bak + '.mr-tmp';
    try {
      // 备份中途被断电留下的 .mr-tmp 一律丢弃
      if (fs.existsSync(bakTmp)) { try { fs.rmSync(bakTmp, { force: true }); } catch (_) { /* ignore */ } }
      if (item.existed) {
        if (!fs.existsSync(bak)) continue;   // 还没备份到这个文件，原文件没动过
        // 完整备份必须和计划时记录的大小一致（老日志没记 size，只能认存在）
        if (item.size != null && fs.statSync(bak).size !== item.size) {
          if (j && j.phase === 'begin') {
            // begin 阶段只做了备份、还没覆盖任何文件：旧内容仍在，半截备份直接丢弃
            fs.rmSync(bak, { force: true });
            continue;
          }
          errors.push('file ' + item.name + ': 备份不完整（' + fs.statSync(bak).size +
            '/' + item.size + ' 字节），拒绝用它覆盖原文件');
          continue;
        }
        copyFileAtomic(bak, live);
      } else if (fs.existsSync(live)) {
        fs.rmSync(live, { force: true });
      }
    } catch (e) { errors.push('file ' + item.name + ': ' + (e && e.message || e)); }
  }
  return errors;
}

/* 上次更新中途失败/被杀后留下的现场：
   ① 旧版 updater 的 <dir>.-update-backup（本版不再使用，但要从残留里救回来）；
   ② 本版的 .update-tx-* 目录：有 tx.json 且没到 commit 的按日志回滚（v0.6 P1-3），
      已提交或没有日志的只清理。 */
function recoverStale(appDir) {
  for (const dir of APP_DIRS) {
    const live = path.join(appDir, dir);
    const legacy = path.join(appDir, dir + LEGACY_BAK);
    if (!fs.existsSync(live) && fs.existsSync(legacy)) {
      try { fs.renameSync(legacy, live); } catch (_) { /* 留给下次 */ }
    }
  }
  try {
    for (const name of fs.readdirSync(appDir)) {
      if (!name.startsWith(TX_PREFIX)) continue;
      const txRoot = path.join(appDir, name);
      const j = readJournal(txRoot);
      if (j && j.phase !== 'commit') {
        const errs = recoverTx(txRoot, appDir, j);
        if (errs.length) {
          try {
            fs.appendFileSync(path.join(appDir, 'update-recovered.log'),
              `[${new Date().toISOString()}] ${name} 回滚未完成：\n${errs.join('\n')}\n`, 'utf8');
          } catch (_) { /* 日志写不进也继续 */ }
          continue;   // 现场留着，下次再试，别把最后的备份删了
        }
        try {
          fs.appendFileSync(path.join(appDir, 'update-recovered.log'),
            `[${new Date().toISOString()}] ${name} 已回滚（phase=${j.phase}）\n`, 'utf8');
        } catch (_) { /* ignore */ }
      }
      try { fs.rmSync(txRoot, { recursive: true, force: true }); } catch (_) { /* 删不掉留给下次 */ }
    }
  } catch (_) { /* 目录读不了就算了 */ }
}

function rollback(plan, srcApp, appDir) {
  const errors = [];
  // 文件：备份过的拷回，原本不存在的删掉；备份还没做（bak 不存在）就说明这个文件没被动过
  for (const item of plan.files) {
    const dst = path.join(appDir, item.name);
    const bak = path.join(plan.bakFiles, item.name);
    try {
      if (item.existed) {
        if (fs.existsSync(bak)) copyFileAtomic(bak, dst);
      } else if (fs.existsSync(dst)) fs.rmSync(dst, { force: true });
    } catch (e) { errors.push('file ' + item.name + ': ' + (e && e.message || e)); }
  }
  // 目录：有备份才回搬；没备份说明还没动过，绝不能删原来的目录
  for (const item of plan.dirs) {
    const dst = path.join(appDir, item.dir);
    const bak = path.join(plan.bakDirs, item.dir);
    try {
      if (fs.existsSync(bak)) {
        if (fs.existsSync(dst)) fs.rmSync(dst, { recursive: true, force: true });
        fs.renameSync(bak, dst);
      } else if (!item.existed && fs.existsSync(dst)) {
        fs.rmSync(dst, { recursive: true, force: true });
      }
    } catch (e) { errors.push('dir ' + item.dir + ': ' + (e && e.message || e)); }
  }
  return errors;
}

/**
 * 把 srcApp 覆盖到 appDir（事务化）。
 * 失败时要么抛出且现场已回滚到更新前，要么抛出且说明回滚本身出错（附 errors）。
 */
function applyUpdate(srcApp, appDir) {
  if (!fs.existsSync(path.join(srcApp, 'main.js'))) throw new Error('new package has no main.js');
  recoverStale(appDir);

  const txRoot = path.join(appDir, TX_PREFIX + Date.now() + '-' + process.pid);
  const bakFiles = path.join(txRoot, 'files');
  const bakDirs = path.join(txRoot, 'dirs');
  fs.mkdirSync(bakFiles, { recursive: true });
  fs.mkdirSync(bakDirs, { recursive: true });

  const plan = { files: [], dirs: [], bakFiles, bakDirs };
  let committed = false;
  try {
    /* 先只做计划、写进 tx.json（此刻一个原文件都还没动），再做破坏性操作：
       中途断电时下次启动能照着这份日志把旧版搬回来。 */
    for (const entry of fs.readdirSync(srcApp, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const live = path.join(appDir, entry.name);
      const existed = fs.existsSync(live);
      // size 记进日志：恢复时用它判断备份是否完整（半截备份不许覆盖原文件）
      plan.files.push({ name: entry.name, existed, size: existed ? fs.statSync(live).size : 0 });
    }
    for (const dir of APP_DIRS) {
      if (!fs.existsSync(path.join(srcApp, dir))) continue;
      plan.dirs.push({ dir, existed: fs.existsSync(path.join(appDir, dir)) });
    }
    writeJournal(txRoot, { v: 1, phase: 'begin', startedAt: Date.now(), files: plan.files, dirs: plan.dirs });

    // 1) 备份根目录文件（逐个覆盖的那批）
    for (const item of plan.files) {
      if (!item.existed) continue;
      // 先写 .mr-tmp 再 rename：备份复制到一半断电只会留下 tmp，正式备份名永远完整
      copyFileAtomic(path.join(appDir, item.name), path.join(bakFiles, item.name));
    }

    // 2) 备份三个应用目录（rename 走，快且原子）；node_modules 一律不动
    for (const item of plan.dirs) {
      if (!item.existed) continue;
      fs.renameSync(path.join(appDir, item.dir), path.join(bakDirs, item.dir));
    }
    writeJournal(txRoot, { v: 1, phase: 'replace', startedAt: Date.now(), files: plan.files, dirs: plan.dirs });

    // 3) 写新内容（这一步任一处失败，下面 catch 里整体回滚）
    for (const item of plan.files) {
      fs.copyFileSync(path.join(srcApp, item.name), path.join(appDir, item.name));
    }
    for (const item of plan.dirs) {
      copyDir(path.join(srcApp, item.dir), path.join(appDir, item.dir), new Set(['node_modules']));
    }
    writeJournal(txRoot, { v: 1, phase: 'commit', startedAt: Date.now(), files: plan.files, dirs: plan.dirs });
    committed = true;
  } catch (e) {
    const errs = rollback(plan, srcApp, appDir);
    if (errs.length) {
      try { fs.writeFileSync(path.join(appDir, 'update-rollback-errors.log'), errs.join('\n'), 'utf8'); } catch (_) {}
      const err = new Error((e && e.message || String(e)) + ' | rollback incomplete: ' + errs.join('; '));
      err.rollbackErrors = errs;
      throw err;
    }
    throw e;
  } finally {
    if (committed) {
      try { fs.rmSync(txRoot, { recursive: true, force: true }); } catch (_) { /* 备份删不掉不影响已提交 */ }
    }
  }
}

function restart(exe, appRoot) {
  let target = exe;
  if (!target || !fs.existsSync(target)) {
    const candidates = fs.existsSync(appRoot)
      ? fs.readdirSync(appRoot).filter((n) => /\.exe$/i.test(n) && !/^electron\.exe$/i.test(n))
      : [];
    target = candidates.length ? path.join(appRoot, candidates[0]) : '';
  }
  if (!target || !fs.existsSync(target)) return false;
  const env = Object.assign({}, process.env);
  delete env.ELECTRON_RUN_AS_NODE;   // 必须清掉，否则 exe 又被当 Node 跑掉
  const child = spawn(target, [], { cwd: appRoot, env, detached: true, stdio: 'ignore' });
  child.unref();
  return true;
}

function main(argv) {
  const a = parseArgs(argv);
  const zip = a.zip, appDir = a.app;
  if (!zip || !appDir || !fs.existsSync(zip) || !fs.existsSync(appDir)) {
    console.error('updater: bad args zip=' + zip + ' app=' + appDir);
    return 1;
  }
  if (a.pid) {
    if (!waitForExit(a.pid, 15000)) {
      // 旧进程还在：文件可能被占用，覆盖会装出半个版本，宁可不更新
      console.error('updater: refused, old process still alive pid=' + a.pid);
      return 2;
    }
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-update-extract-'));
  try {
    extract(zip, tmp);
    const srcApp = path.join(tmp, 'resources', 'app');
    if (!fs.existsSync(srcApp)) throw new Error('zip has no resources/app');
    applyUpdate(srcApp, appDir);
    // 第 4 条：更新包来自已校验的 zip，安装后把它的整包 sha256 记为 package 类型，
    // 关于页即可显示「已校验包」的前 8 位（源码包里是内容指纹 content 类型）。
    if (a.sha && /^[0-9a-f]{8,64}$/i.test(a.sha)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));
        BuildInfo.writeBuildInfo(appDir, pkg.version, a.sha, a.published, 'package');
      } catch (e) { /* 写不进不影响更新本身 */ }
    }
    if (a['no-restart'] !== '1') {
      const appRoot = path.resolve(appDir, '..', '..');
      // 文件已经装好并提交，重启失败不回滚（回滚只会让用户既没有新版也打不开）
      if (!restart(a.exe, appRoot)) console.error('updater: applied but restart failed (exe not found)');
    }
    console.log('updater: applied');
    return 0;
  } catch (e) {
    console.error('updater: failed ' + (e && (e.stack || e.message) || e));
    return 1;
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* 尽力清理 */ }
  }
}

module.exports = {
  parseArgs, waitForExit, extract, copyDir, applyUpdate, restart, main,
  recoverStale, APP_DIRS, TX_PREFIX
};
if (require.main === module) process.exit(main(process.argv.slice(2)));
