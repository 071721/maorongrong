#!/usr/bin/env node
'use strict';
// EPIPE 防护：输出管道被关掉时 console.log 会抛 EPIPE，把 Electron 主进程的错误弹窗顶出来。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6 回归（修复清单 P3-3）：README / 版本号 / 构建信息同步自检。
   以前 `package.json` 的 description 还写着 v0.4.2，README 顶部写 v0.4.5，
   `latest.json` 又是另一套时间戳 —— 三处各说各话，看文档的人分不清哪个是真的。
   这里把"谁该跟谁一致"钉死：
     package.version        合法 SemVer，且 description 里的版本号必须与它相同
     latest.json.version    <= package.version（线上版本不能比源码新）
     README 顶部「已发布」段  必须写 latest.json.version（已发布版本）
     README 下载文件名       必须与 latest.json assets.win64.file 一致
   用法：node tools/v050_sync_check.js */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SEMVER = /^\d+\.\d+\.\d+$/;

let pass = 0;
const fails = [];
function ok(cond, msg) { if (cond) pass += 1; else fails.push(msg); }
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }
function cmpVer(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

// ---- package.json ----
let pkg;
try { pkg = JSON.parse(read('package.json')); }
catch (e) { console.log('FAIL package.json 读不出来: ' + e.message); process.exit(1); }
const ver = String(pkg.version || '');
ok(SEMVER.test(ver), `package.version="${ver}" 不是 x.y.z`);
ok(pkg.name === 'desktop-cat', 'package.name 被改了（改名等于换应用数据目录）：' + pkg.name);

const desc = String(pkg.description || '');
const descVer = /v(\d+\.\d+\.\d+)/.exec(desc);
ok(!!descVer, 'package.description 里没有版本号（应当写明当前版本）');
if (descVer) ok(descVer[1] === ver, `description 版本 v${descVer[1]} != package.version ${ver}`);

// ---- latest.json（线上已发布） ----
let latest = null;
try { latest = JSON.parse(read('latest.json')); }
catch (e) { fails.push('latest.json 读不出来: ' + e.message); }
if (latest) {
  const lv = String(latest.version || '');
  ok(SEMVER.test(lv), `latest.json version="${lv}" 不是 x.y.z`);
  if (SEMVER.test(lv) && SEMVER.test(ver)) {
    ok(cmpVer(lv, ver) <= 0, `latest.json ${lv} 比源码 ${ver} 还新（线上版本不该超前）`);
  }
  const asset = latest.assets && latest.assets.win64;
  ok(!!asset && !!asset.file, 'latest.json 缺 assets.win64.file');
  if (asset && asset.file) {
    ok(/^[^\s/\\]+\.zip$/.test(asset.file), 'latest.json 资产文件名不像 zip: ' + asset.file);
    ok(String(asset.file).includes('v' + lv), `资产文件名 ${asset.file} 与版本 ${lv} 不一致`);
    ok(/^[0-9a-f]{64}$/.test(String(asset.sha256 || '')), 'latest.json 资产 sha256 不是 64 位 hex');
    if (asset.downloadName) {
      ok(String(asset.downloadName).includes('v' + lv), `downloadName ${asset.downloadName} 与版本 ${lv} 不一致`);
    }
  }
  ok(/^[0-9a-f]{64}$/.test(String(latest.buildSha || '')), 'latest.json buildSha 不是 64 位 hex');
}

// ---- README ----
const readme = read('README.md');
const pubBlock = /v(\d+\.\d+\.\d+)[^\n]*?（已发布/.exec(readme);
ok(!!pubBlock, 'README 顶部没找到「vX.Y.Z …（已发布」段落');
if (pubBlock && latest) {
  ok(pubBlock[1] === String(latest.version),
    `README 已发布版本 v${pubBlock[1]} != latest.json ${latest.version}`);
}
if (latest && latest.assets && latest.assets.win64) {
  const name = latest.assets.win64.downloadName || latest.assets.win64.file;
  ok(readme.includes(name), `README 里没有出现线上资产名 ${name}`);
}
// 源码版本要在 README 里出现（否则读者不知道仓库现在是什么版本）
ok(readme.includes('v' + ver), `README 里没有提到当前源码版本 v${ver}`);
ok(readme.includes('docs/修复清单-改动说明.md'), 'README 没链到 docs/修复清单-改动说明.md（本轮改动说明）');

console.log(`v050_sync_check: ${pass} passed, ${fails.length} failed`);
if (fails.length) {
  fails.forEach((f) => console.log('FAIL ' + f));
  process.exit(1);
}
console.log('PASS ' + pass);   // release_check.py 靠这行计数
console.log('全部通过');
if (process.versions && process.versions.electron) {
  try { require('electron').app.quit(); } catch (_) { /* 已在纯 node 环境 */ }
}
