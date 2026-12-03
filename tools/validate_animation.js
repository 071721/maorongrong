#!/usr/bin/env node
'use strict';
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6.0 Batch 3：animations.json 校验 CLI
   用法：
     node tools/validate_animation.js <animations.json | 宠物包目录> [--json]
   校验逻辑直接复用 src/shared/animation-schema.js —— 和运行时是同一份代码，
   所以「这里通过」等价于「渲染层能吃」。 */

const fs = require('fs');
const path = require('path');
const S = require('../src/shared/animation-schema.js');

function die(msg) {
  console.error(msg);
  process.exit(2);
}

const args = process.argv.slice(2);
const asJson = args.indexOf('--json') >= 0;
const target = args.filter((a) => a !== '--json')[0];
if (!target) die('用法：node tools/validate_animation.js <animations.json | 宠物包目录> [--json]');

let file = path.resolve(target);
if (!fs.existsSync(file)) die('路径不存在：' + target);
if (fs.statSync(file).isDirectory()) {
  const manifestPath = path.join(file, 'manifest.json');
  let entry = 'animations.json';
  if (fs.existsSync(manifestPath)) {
    try {
      const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const anims = (m && m.animations) || {};
      const first = Object.keys(anims).map((k) => anims[k] && anims[k].entry).filter(Boolean)[0];
      if (first) entry = first;
    } catch (e) {
      die('manifest.json 解析失败：' + e.message);
    }
  }
  file = path.join(file, entry);
  if (!fs.existsSync(file)) die('找不到动画文件：' + path.relative(process.cwd(), file));
}

const text = fs.readFileSync(file, 'utf8');
const bytes = Buffer.byteLength(text, 'utf8');
const r = S.normalize(text);

const report = {
  file: path.relative(process.cwd(), file),
  bytes,
  ok: r.ok,
  error: r.error || null,
  warnings: r.ok ? r.warnings : [],
  animations: r.ok ? Object.keys(r.animations).map((n) => ({
    name: n,
    durationMs: r.animations[n].durationMs,
    loop: r.animations[n].loop,
    tracks: r.animations[n].tracks.length
  })) : []
};

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else if (r.ok) {
  console.log(`通过：${report.file}（${bytes} 字节，${report.animations.length} 条动画）`);
  report.animations.forEach((a) => console.log(`  - ${a.name}：${a.durationMs}ms / ${a.loop} / ${a.tracks} 条轨道`));
  report.warnings.forEach((w) => console.log('  ! ' + w));
} else {
  console.log(`不通过：${report.file}`);
  console.log('  ' + r.error);
}

process.exit(r.ok ? 0 : 1);
