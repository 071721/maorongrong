'use strict';
/* 执行清单第 4 条：关于页显示版本号 + 当前包 sha256 前 8 位。
   规则：
   - 打包时 build_portable.py 把 zip 的 sha256 写进 resources/app/build-info.json；
     更新器安装新包时也会按同样格式重写该文件（不依赖 zip 名）。
   - 源码运行（electron .）没有该文件，显示「开发版」，不显示哈希。
   - 只取前 8 位，避免长串占满设置卡片；用户报问题时能对上号即可。
   本模块只做「读取 + 写入」，不联网。

   v0.6 修复（P2-7）：
   - 写入前强校验：版本号必须整串合法、sha256 必须是完整 64 位 hex，否则拒绝写；
   - 目标目录必须存在；
   - 先写 .tmp 再 rename 覆盖，中途失败不会留下半截 JSON；
   - 返回 {ok:false, reason} 而不是静默写一份空哈希。 */
const fs = require('fs');
const path = require('path');

const VERSION_RE = /^\d+(?:\.\d+){1,3}$/;

function normalizeHash(value) {
  const h = String(value == null ? '' : value).trim().toLowerCase();
  return /^[0-9a-f]{64}$/.test(h) ? h : '';
}

// 从 appDir 读 build-info.json；缺文件/坏 JSON/非法哈希一律当作没有。
function readBuildInfo(appDir) {
  const file = path.join(appDir || __dirname, 'build-info.json');
  let raw = null;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { /* 开发态或坏文件 */ }
  const hash = raw ? normalizeHash(raw.sha256) : '';
  return {
    version: raw && typeof raw.version === 'string' ? raw.version.slice(0, 24) : '',
    sha256: hash,
    sha8: hash ? hash.slice(0, 8) : '',
    published: raw && typeof raw.published === 'string' ? raw.published.slice(0, 24) : '',
    kind: raw && raw.kind === 'package' ? 'package' : 'content',
    found: !!hash
  };
}

function validVersion(version) {
  const v = String(version == null ? '' : version).trim();
  return VERSION_RE.test(v) ? v : '';
}

/**
 * 打包/更新器写入：统一格式。
 * @returns {{ok:boolean, reason?:string, data?:object}}
 *   ok=false 时不写文件，调用方应把这个原因写进构建日志而不是假装成功。
 */
function writeBuildInfo(appDir, version, sha256, published, kind) {
  const dir = appDir || __dirname;
  const ver = validVersion(version);
  if (!ver) return { ok: false, reason: 'bad_version' };
  const hash = normalizeHash(sha256);
  if (!hash) return { ok: false, reason: 'bad_sha256' };
  try {
    if (!fs.statSync(dir).isDirectory()) return { ok: false, reason: 'not_a_dir' };
  } catch (_) {
    return { ok: false, reason: 'no_dir' };
  }
  const data = {
    version: ver,
    sha256: hash,
    published: String(published || new Date().toISOString().slice(0, 10)),
    kind: kind === 'package' ? 'package' : 'content'
  };
  const file = path.join(dir, 'build-info.json');
  const tmp = file + '.' + process.pid + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch (_) {}
    return { ok: false, reason: 'write_failed', error: String(e && e.message || e) };
  }
  return { ok: true, data };
}

module.exports = { readBuildInfo, writeBuildInfo, normalizeHash, validVersion };
