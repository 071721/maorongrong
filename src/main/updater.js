'use strict';
/* 执行清单第 3 条：应用退出后由独立进程完成更新。
   由 main.js 用 Electron 运行时以 ELECTRON_RUN_AS_NODE=1 拉起，跑的是纯 Node 代码。
   只覆盖 resources/app 下的源码，保留 node_modules 与用户设置（%APPDATA% 不在 app 目录里）。
   --no-restart 1 仅供回归测试使用，正式更新绝不传。 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const BuildInfo = require('../shared/build-info');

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

function applyUpdate(srcApp, appDir) {
  if (!fs.existsSync(path.join(srcApp, 'main.js'))) throw new Error('new package has no main.js');
  // 根目录文件逐个覆盖（main.js / i18n.js / index.html / package.json …）
  for (const entry of fs.readdirSync(srcApp, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    fs.copyFileSync(path.join(srcApp, entry.name), path.join(appDir, entry.name));
  }
  // 三个应用目录整体替换，避免旧文件残留；node_modules 一律不动。
  for (const dir of ['src', 'pets', 'assets']) {
    const fresh = path.join(srcApp, dir);
    if (!fs.existsSync(fresh)) continue;
    const old = path.join(appDir, dir);
    const backup = path.join(appDir, dir + '.-update-backup');
    if (fs.existsSync(backup)) fs.rmSync(backup, { recursive: true, force: true });
    if (fs.existsSync(old)) fs.renameSync(old, backup);
    try {
      copyDir(fresh, old, new Set(['node_modules']));
      if (fs.existsSync(backup)) fs.rmSync(backup, { recursive: true, force: true });
    } catch (e) {
      if (fs.existsSync(backup) && !fs.existsSync(old)) fs.renameSync(backup, old);
      throw e;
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
  if (a.pid) waitForExit(a.pid, 15000);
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
      if (!restart(a.exe, appRoot)) throw new Error('cannot find exe to restart');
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

module.exports = { parseArgs, waitForExit, extract, copyDir, applyUpdate, restart, main };
if (require.main === module) process.exit(main(process.argv.slice(2)));
