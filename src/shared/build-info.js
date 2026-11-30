'use strict';
/* 执行清单第 4 条：关于页显示版本号 + 当前包 sha256 前 8 位。
   规则：
   - 打包时 build_portable.py 把 zip 的 sha256 写进 resources/app/build-info.json；
     更新器安装新包时也会按同样格式重写该文件（不依赖 zip 名）。
   - 源码运行（electron .）没有该文件，显示「开发版」，不显示哈希。
   - 只取前 8 位，避免长串占满设置卡片；用户报问题时能对上号即可。
   本模块只做「读取 + 规范化」，不联网。 */
const fs = require('fs');
const path = require('path');

function normalizeHash(value) {
  const h = String(value == null ? '' : value).trim().toLowerCase();
  return /^[0-9a-f]{8,64}$/.test(h) ? h : '';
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

// 打包/更新器写入：统一格式，只有合法哈希才写，避免把「开发版」写进包里。
function writeBuildInfo(appDir, version, sha256, published, kind) {
  const hash = normalizeHash(sha256);
  const data = {
    version: String(version || ''),
    sha256: hash,
    published: String(published || new Date().toISOString().slice(0, 10)),
    kind: kind === 'package' ? 'package' : 'content'
  };
  fs.writeFileSync(path.join(appDir || __dirname, 'build-info.json'),
    JSON.stringify(data, null, 2) + '\n');
  return data;
}

module.exports = { readBuildInfo, writeBuildInfo, normalizeHash };
