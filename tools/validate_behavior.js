#!/usr/bin/env node
'use strict';
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6.0 Batch 4：behaviors.json 校验 CLI
   用法：
     node tools/validate_behavior.js <behaviors.json | 宠物包目录> [--json]
   校验逻辑复用 src/shared/behavior-schema.js，和运行时同一份代码。
   如果同目录有 animations.json，会顺带检查状态引用的动画是否存在（只 warning）。 */

const fs = require('fs');
const path = require('path');
const S = require('../src/shared/behavior-schema.js');
const A = require('../src/shared/animation-schema.js');
const E = require('../src/shared/event-types.js');

function die(msg) {
  console.error(msg);
  process.exit(2);
}

const args = process.argv.slice(2);
const asJson = args.indexOf('--json') >= 0;
const target = args.filter((a) => a !== '--json')[0];
if (!target) die('用法：node tools/validate_behavior.js <behaviors.json | 宠物包目录> [--json]');

let file = path.resolve(target);
if (!fs.existsSync(file)) die('路径不存在：' + target);

let animationNames = null;
if (fs.statSync(file).isDirectory()) {
  const dir = file;
  let entry = 'behaviors/default.json';
  const manifestPath = path.join(dir, 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const e = m && m.behaviors && m.behaviors.entry;
      if (e) entry = e;
    } catch (err) {
      die('manifest.json 解析失败：' + err.message);
    }
  }
  const animFile = path.join(dir, 'animations.json');
  if (fs.existsSync(animFile)) {
    const ar = A.normalize(fs.readFileSync(animFile, 'utf8'));
    if (ar.ok) animationNames = Object.keys(ar.animations);
  }
  file = path.join(dir, entry);
  if (!fs.existsSync(file)) die('找不到行为文件：' + path.relative(process.cwd(), file));
}

const text = fs.readFileSync(file, 'utf8');
const bytes = Buffer.byteLength(text, 'utf8');
const r = S.normalize(text, {
  animations: animationNames,
  eventTypes: Object.keys(E.TYPE).map((k) => E.TYPE[k])
});

const report = {
  file: path.relative(process.cwd(), file),
  bytes,
  ok: r.ok,
  error: r.error || null,
  warnings: r.ok ? r.warnings : [],
  initial: r.ok ? r.initial : null,
  states: r.ok ? Object.keys(r.states) : [],
  transitions: r.ok ? r.transitions.length : 0
};

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else if (r.ok) {
  console.log(`通过：${report.file}（${bytes} 字节，${report.states.length} 个状态，${report.transitions} 条转移）`);
  console.log(`  初始状态：${report.initial}`);
  report.warnings.forEach((w) => console.log('  ! ' + w));
} else {
  console.log(`不通过：${report.file}`);
  console.log('  ' + r.error);
}

process.exit(r.ok ? 0 : 1);
