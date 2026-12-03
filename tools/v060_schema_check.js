#!/usr/bin/env node
'use strict';
// EPIPE 防护：输出管道被关掉时 console.log 会抛 EPIPE，把 Electron 主进程的错误弹窗顶出来。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6.0 Batch 1 回归：Manifest Schema v3 + 逐级迁移 + 声明式字段校验。
   要点：
     - v1（无 schemaVersion）/ v2 / v3 三种包都能装，迁移后统一是 3
     - 官方 16 只宠物 manifest 全部通过，且清洗后的对象形状不变（不带 v3 新字段）
     - 新增 adapter：declarative-svg；species 放开受限字符串，但 cat/dog 语义不变
     - 动画名先只放到 KNOWN + shake（保守），自定义名仍然被拒
     - 声明式宠物的 appearance / animations / behaviors 三个资源缺一即错（不是 warning）
   用法：node tools/v060_schema_check.js */

const fs = require('fs');
const os = require('os');
const path = require('path');

const S = require('../src/shared/pet-schema.js');
const ROOT = path.join(__dirname, '..');

let pass = 0;
const fails = [];
function ok(cond, msg) { if (cond) pass += 1; else fails.push(msg); }
function eq(actual, expected, msg) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  ok(a === b, `${msg}（实际 ${a}，期望 ${b}）`);
}
function hasError(r, needle) {
  return !r.ok && r.errors.some((e) => String(e).includes(needle));
}
function hasWarning(r, needle) {
  return r.ok && (r.warnings || []).some((e) => String(e).includes(needle));
}

// ---- 临时宠物包目录：给资源存在性检查用 ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-v060-schema-'));
function touch(rel, body) {
  const p = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, body || '', 'utf8');
  return p;
}
touch('appearance.svg', '<svg viewBox="0 0 400 400"/>');
touch('animations.json', '{"version":1,"animations":{}}');
touch('behaviors.json', '{"version":1,"states":{}}');
touch('preview.png', 'png');

// 官方猫 manifest 的骨架（v1，无 schemaVersion）
function baseV1() {
  return {
    manifestVersion: 1,
    id: 'official.cat.default',
    name: { 'zh-CN': '猫咪' },
    description: { 'zh-CN': '猫' },
    version: '1.0.0',
    species: 'cat',
    author: 'Maorongrong',
    runtime: { minVersion: '0.3.0', adapter: 'cat' },
    appearance: { type: 'svg' },
    animations: { idle: { type: 'native' }, typing: { type: 'native' } },
    behaviors: { entry: 'behaviors/default.json' },
    capabilities: ['keyboard.activity']
  };
}
function baseV2() { return Object.assign(baseV1(), { schemaVersion: 2 }); }
// 最小合法的声明式包
function decl(extra) {
  return Object.assign({
    manifestVersion: 1,
    schemaVersion: 3,
    id: 'community.fox.red',
    name: { 'zh-CN': '赤狐', en: 'Red Fox' },
    version: '1.0.0',
    species: 'fox',
    author: 'Community',
    runtime: { adapter: 'declarative-svg', minVersion: '0.6.0' },
    appearance: { type: 'svg', entry: 'appearance.svg', viewBox: '0 0 400 400' },
    animations: {
      idle: { type: 'declarative', entry: 'animations.json' },
      blink: { type: 'declarative', entry: 'animations.json' },
      shake: { type: 'declarative', entry: 'animations.json' }
    },
    behaviors: { entry: 'behaviors.json' },
    capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction'],
    preview: { entry: 'preview.png' }
  }, extra || {});
}

// ---- 1. 官方 16 只：全部通过，且形状与 v0.5.3 一致 ----
const officialDir = path.join(ROOT, 'pets', 'official');
const officialNames = fs.readdirSync(officialDir).filter((d) =>
  fs.existsSync(path.join(officialDir, d, 'manifest.json')));
ok(officialNames.length === 16, `官方宠物应有 16 个 manifest，实际 ${officialNames.length}`);
let officialAllOk = true;
for (const d of officialNames) {
  const file = path.join(officialDir, d, 'manifest.json');
  const r = S.loadManifestFile(file);
  if (!r.ok) { officialAllOk = false; fails.push(`官方 ${d} 校验失败：${r.errors.join(' | ')}`); }
  else if (r.warnings.length) { officialAllOk = false; fails.push(`官方 ${d} 出现 warning：${r.warnings.join(' | ')}`); }
}
ok(officialAllOk, '官方 16 只宠物 manifest 校验应全通过且无 warning');
// 旧包的清洗结果不能多出 v3 字段（否则比对形状的老回归会挂）
const oldClean = S.validateManifest(baseV1(), null).manifest;
eq(Object.keys(oldClean.appearance).sort(), ['entry', 'type'], 'v1 包清洗后 appearance 只应有 type/entry');
ok(!('preview' in oldClean), 'v1 包清洗后不应出现 preview 字段');
eq(oldClean.animations.idle, { type: 'native' }, 'v1 包动画清洗后应保持 {type:native}');
eq(oldClean.schemaVersion, 3, 'v1 包迁移后 schemaVersion 应为 3');

// ---- 2. 三种 schemaVersion 都能装 ----
const rV1 = S.validateManifest(baseV1(), null);
ok(rV1.ok, 'v1 包（无 schemaVersion）应通过');
eq(rV1.migratedFrom, 1, 'v1 包应记录 migratedFrom=1');
const rV2 = S.validateManifest(baseV2(), null);
ok(rV2.ok, 'v2 包应通过');
eq(rV2.migratedFrom, 2, 'v2 包应记录 migratedFrom=2');
eq(rV2.manifest.schemaVersion, 3, 'v2 包迁移后 schemaVersion 应为 3');
const v3 = baseV2(); v3.schemaVersion = 3;
const rV3 = S.validateManifest(v3, null);
ok(rV3.ok, 'v3 包应通过');
eq(rV3.migratedFrom, null, 'v3 包不应报迁移来源');

// ---- 3. 版本号边界 ----
ok(hasError(S.validateManifest(Object.assign(baseV1(), { schemaVersion: 4 }), null), 'schemaVersion 非法'),
  'schemaVersion 4 应被拒');
ok(hasError(S.validateManifest(Object.assign(baseV1(), { schemaVersion: '2' }), null), 'schemaVersion 非法'),
  'schemaVersion 字符串应被拒');
ok(hasError(S.validateManifest(Object.assign(baseV1(), { manifestVersion: 2 }), null), 'manifestVersion'),
  'manifestVersion 2 应被拒');

// ---- 4. adapter / species ----
ok(hasError(S.validateManifest(Object.assign(baseV1(), { runtime: { adapter: 'live2d', minVersion: '0.6.0' } }), null),
  'adapter'), '未知 adapter 应被拒');
const foxOk = S.validateManifest(Object.assign(baseV1(), { species: 'fox' }), null);
ok(foxOk.ok, 'species=fox 应通过');
eq(foxOk.manifest.species, 'fox', 'species 应原样保留 fox');
ok(S.validateManifest(Object.assign(baseV1(), { species: 'red-panda' }), null).ok, 'species=red-panda 应通过');
ok(!S.validateManifest(Object.assign(baseV1(), { species: 'Fox' }), null).ok, 'species 大写应被拒');
ok(!S.validateManifest(Object.assign(baseV1(), { species: 'a' }), null).ok, 'species 单字符应被拒');
ok(!S.validateManifest(Object.assign(baseV1(), { species: 'cat!' }), null).ok, 'species 带符号应被拒');
ok(!S.validateManifest(Object.assign(baseV1(), { species: 'x'.repeat(40) }), null).ok, 'species 超长应被拒');

// ---- 5. 动画名：KNOWN + shake，自定义仍被拒 ----
const sha = baseV1();
sha.animations = { idle: { type: 'native' }, shake: { type: 'native' } };
ok(S.validateManifest(sha, null).ok, '动画名 shake 应被接受');
const custom = baseV1();
custom.animations = { idle: { type: 'native' }, wag: { type: 'native' } };
ok(hasError(S.validateManifest(custom, null), '未知动画名'), '自定义动画名 wag 应仍被拒');
const badType = baseV1();
badType.animations = { idle: { type: 'script' } };
ok(hasError(S.validateManifest(badType, null), 'type 必须是'), '动画 type=script 应被拒');

// ---- 6. 声明式包：完整通过 + 清洗字段 ----
const dFull = S.validateManifest(decl(), tmp);
ok(dFull.ok, '完整声明式包应通过：' + (dFull.ok ? '' : dFull.errors.join(' | ')));
if (dFull.ok) {
  eq(dFull.manifest.appearance.viewBox, '0 0 400 400', '声明式包应保留 viewBox');
  eq(dFull.manifest.animations.idle, { type: 'declarative', entry: 'animations.json' },
    '声明式动画应保留 entry');
  eq(dFull.manifest.preview, { entry: 'preview.png' }, '声明式包应保留 preview');
  eq(dFull.manifest.species, 'fox', '声明式包 species 应保留');
}

// ---- 7. 声明式包：资源缺失即错（不是 warning）----
const dNoApp = decl(); delete dNoApp.appearance.entry;
ok(hasError(S.validateManifest(dNoApp, tmp), 'appearance.entry'), '声明式缺 appearance.entry 应报错');
const dNoBox = decl(); delete dNoBox.appearance.viewBox;
ok(hasError(S.validateManifest(dNoBox, tmp), 'viewBox'), '声明式缺 viewBox 应报错');
const dBadBox = decl(); dBadBox.appearance.viewBox = '0 0 400';
ok(hasError(S.validateManifest(dBadBox, tmp), 'viewBox'), 'viewBox 只有三个数应报错');
const dMissingSvg = decl({ appearance: { type: 'svg', entry: 'nope.svg', viewBox: '0 0 400 400' } });
ok(hasError(S.validateManifest(dMissingSvg, tmp), '不存在'), '声明式外观文件不存在应报错');
const dNative = decl({ animations: { idle: { type: 'native' } } });
ok(hasError(S.validateManifest(dNative, tmp), '必须是 declarative'), '声明式包用 native 动画应报错');
const dNoAnimEntry = decl({ animations: { idle: { type: 'declarative' } } });
ok(hasError(S.validateManifest(dNoAnimEntry, tmp), 'entry 必须是包内相对路径'), '声明式动画缺 entry 应报错');
const dMissingAnim = decl({
  animations: { idle: { type: 'declarative', entry: 'nope.json' } }
});
ok(hasError(S.validateManifest(dMissingAnim, tmp), '不存在'), '声明式动画文件不存在应报错');
const dNoBeh = decl(); delete dNoBeh.behaviors;
ok(hasError(S.validateManifest(dNoBeh, tmp), 'behaviors.entry'), '声明式缺 behaviors 应报错');
const dMissingBeh = decl({ behaviors: { entry: 'nope.json' } });
ok(hasError(S.validateManifest(dMissingBeh, tmp), '不存在'), '声明式行为文件不存在应报错');

// ---- 8. 路径安全：穿越 / 绝对路径 / 协议头 ----
const trav = decl(); trav.appearance.entry = '../escape.svg';
ok(hasError(S.validateManifest(trav, tmp), '相对路径'), 'appearance.entry 带 .. 应被拒');
const abs = decl(); abs.behaviors = { entry: 'C:\\evil.json' };
ok(hasError(S.validateManifest(abs, tmp), '相对路径'), '绝对路径 entry 应被拒');
const proto = decl(); proto.animations = { idle: { type: 'declarative', entry: 'file:///c:/x.json' } };
ok(hasError(S.validateManifest(proto, tmp), '相对路径'), '协议头 entry 应被拒');

// 老包（native）路径不存在仍然只是 warning，不改变 v0.5.3 行为
const oldMissing = baseV2();
oldMissing.appearance = { type: 'svg', entry: 'gone.svg' };
const rOldMissing = S.validateManifest(oldMissing, tmp);
ok(rOldMissing.ok, 'native 包外观文件不存在仍应能通过（兼容旧包）');
ok(hasWarning(rOldMissing, '不存在'), 'native 包外观文件不存在应给 warning');

// 预览图路径不合法只忽略并 warning，不拦安装
const badPreview = decl({ preview: { entry: '../p.png' } });
const rBadPreview = S.validateManifest(badPreview, tmp);
ok(rBadPreview.ok, 'preview 路径不合法不应拦安装');
ok(hasWarning(rBadPreview, 'preview'), 'preview 路径不合法应给 warning');
ok(rBadPreview.ok && !('preview' in rBadPreview.manifest), '非法 preview 不应进清洗结果');

// ---- 9. capabilities ----
const cap = baseV1();
cap.capabilities = ['keyboard.activity', 'clipboard.read'];
ok(hasError(S.validateManifest(cap, null), '未知能力'), '未登记能力应被拒');
const emptyCap = baseV1();
emptyCap.capabilities = [];
ok(S.validateManifest(emptyCap, null).ok, 'capabilities 空数组应允许（不订阅输入）');

// ---- 结果 ----
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* 临时目录清不掉不影响结论 */ }

console.log(`v060_schema_check: ${pass} passed, ${fails.length} failed`);
if (fails.length) {
  fails.forEach((f) => console.log('FAIL ' + f));
  process.exit(1);
}
console.log('PASS ' + pass);   // release_check.py 靠这行计数
console.log('全部通过');
// release_check.py 用 electron.exe 跑全部脚本；纯 node 脚本必须自己退出，
// 否则 Electron 会挂着等窗口（v037 踩过同一个坑）。
if (process.versions && process.versions.electron) {
  try { require('electron').app.quit(); } catch (_) { /* 已在纯 node 环境 */ }
}
