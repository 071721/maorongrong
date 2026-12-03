#!/usr/bin/env node
'use strict';
// EPIPE 防护：输出管道被关掉时 console.log 会抛 EPIPE。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6.0 Batch 6 回归：示例包 + 安装期资源体检 + 预览图。
   要点：
     - examples/pet-package-fox-demo 能原样打包安装，动画/行为/外观都能读出
     - 外观 SVG 带 <script> 的包在安装期就被拒，且不覆盖已装好的同 id 包
     - manifest 声明了动画但文件里没有 / 行为引用不存在的动画，同样拒装
     - 失败安装不残留 .install-* 临时目录；重装同 id 走 replaced 且不留 .old-*
     - 预览图以 data URL 返回；没声明 preview.entry 或文件缺失时是 null
   用法：node tools/v060_install_check.js（纯 Node，不需要 Electron） */

const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');

const { PetPackageManager } = require('../src/main/pet-package-manager.js');
const ROOT = path.join(__dirname, '..');
const EXAMPLE = path.join(ROOT, 'examples', 'pet-package-fox-demo');

let pass = 0;
const fails = [];
function ok(cond, msg) { if (cond) pass += 1; else fails.push(msg); }
function eq(actual, expected, msg) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  ok(a === b, `${msg}（实际 ${a}，期望 ${b}）`);
}
function includes(hay, needle, msg) {
  ok(String(hay || '').includes(needle), `${msg}（实际 ${hay}）`);
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-v060-install-'));
const userData = path.join(tmpRoot, 'userdata');
const work = path.join(tmpRoot, 'work');
fs.mkdirSync(userData, { recursive: true });
fs.mkdirSync(work, { recursive: true });

function copyExample(name) {
  const dest = path.join(work, name);
  fs.cpSync(EXAMPLE, dest, { recursive: true });
  return dest;
}
function zipDir(srcDir, zipPath) {
  const zip = new AdmZip();
  (function walk(dir, rel) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) walk(full, r);
      else zip.addFile(r, fs.readFileSync(full));
    }
  })(srcDir, '');
  zip.writeZip(zipPath);
  return zipPath;
}
function editJson(file, fn) {
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  fn(doc);
  fs.writeFileSync(file, JSON.stringify(doc, null, 2), 'utf8');
}
function petsDirEntries() {
  try { return fs.readdirSync(path.join(userData, 'pets')); } catch (_) { return []; }
}
function noTemps() {
  return petsDirEntries().filter((n) => n.startsWith('.install-') || /\.old-\d+/.test(n));
}

const mgr = new PetPackageManager(userData);
mgr.scan();

// ---- 1. 示例包原样安装 ----
const goodZip = zipDir(EXAMPLE, path.join(work, 'fox-demo.mrpet'));
const r1 = mgr.installPackage(goodZip);
ok(r1.ok === true, '示例包应安装成功：' + (r1.reason || ''));
eq(r1.id, 'community.fox.demo', '安装返回的 id');
eq(r1.version, '1.0.0', '安装返回的版本');
eq(r1.replaced, false, '首次安装不是替换');
eq((mgr.get('community.fox.demo') || {}).source, 'user', '示例包登记为 user');

// ---- 2. 三件套都能按声明式口径读出 ----
const app = mgr.readAppearance('community.fox.demo');
ok(app && app.ok === true, 'readAppearance 应成功');
eq(app && app.viewBox, '0 0 200 200', 'readAppearance 的 viewBox');
includes(app && app.text, 'data-part="tail"', '外观 SVG 带 data-part="tail"');
const anims = mgr.readAnimations('community.fox.demo');
ok(anims && anims.ok === true, 'readAnimations 应成功');
eq(anims && anims.entries, ['animations.json'], '动画按 entry 去重');
eq(anims && Object.keys(anims.doc.animations).sort(), ['happy', 'idle', 'shake', 'sleep', 'typing'], '动画名集合');
eq(anims && anims.doc.animations.idle.durationMs, 3200, 'idle 时长');
const beh = mgr.readBehaviorTree('community.fox.demo');
ok(beh && beh.ok === true, 'readBehaviorTree 应成功');
eq(beh && beh.doc.initial, 'idle', '行为初始状态');
eq(beh && beh.doc.transitions.length, 3, '行为转移条数');

// ---- 3. 预览图 ----
const preview = mgr.readPreview('community.fox.demo');
ok(typeof preview === 'string' && preview.startsWith('data:image/svg+xml;base64,'), '预览图应是 SVG data URL');
const decoded = preview ? Buffer.from(preview.split(',')[1], 'base64').toString('utf8') : '';
includes(decoded, '<svg', '预览 data URL 解码后是 SVG');
ok(mgr.readPreview('official.cat.default') === null, '内置宠物没有 preview，应返回 null');
ok(mgr.readPreview('nope.nope.nope') === null, '不存在的 id 返回 null');

// ---- 4. 重装同 id：replaced=true，且不留 .old-* ----
const r2 = mgr.installPackage(goodZip);
ok(r2.ok === true && r2.replaced === true, '同 id 重装应成功且标记 replaced');
eq(noTemps(), [], '重装后不应残留临时目录');

// ---- 5. 外观带 <script> 的包必须拒装，且不覆盖已装好的版本 ----
const badSvg = copyExample('bad-svg');
const svgFile = path.join(badSvg, 'pet.svg');
fs.writeFileSync(svgFile,
  fs.readFileSync(svgFile, 'utf8').replace('</svg>', '<script>alert(1)</script></svg>'), 'utf8');
const r3 = mgr.installPackage(zipDir(badSvg, path.join(work, 'bad-svg.mrpet')));
ok(r3.ok === false, '带 script 的 SVG 包应被拒装');
includes(r3.reason, '安全检查', '拒装原因应指向安全检查');
eq(noTemps(), [], '拒装后不应残留临时目录');
const appAfter = mgr.readAppearance('community.fox.demo');
ok(appAfter && appAfter.ok === true && appAfter.text.indexOf('script') < 0, '拒装不应破坏已装好的同 id 包');

// ---- 6. manifest 声明了动画，但文件里被删掉 ----
const missingAnim = copyExample('missing-anim');
editJson(path.join(missingAnim, 'animations.json'), (doc) => { delete doc.animations.shake; });
const r4 = mgr.installPackage(zipDir(missingAnim, path.join(work, 'missing-anim.mrpet')));
ok(r4.ok === false, '缺声明动画的包应被拒装');
includes(r4.reason, '不存在', '拒装原因应说明动画不存在');
includes(r4.reason, 'shake', '拒装原因应点名 shake');

// ---- 7. 行为状态引用了未定义的动画 ----
const badBeh = copyExample('bad-beh');
editJson(path.join(badBeh, 'behaviors.json'), (doc) => { doc.states.shake.animation = 'no_such_anim'; });
const r5 = mgr.installPackage(zipDir(badBeh, path.join(work, 'bad-beh.mrpet')));
ok(r5.ok === false, '引用未知动画的包应被拒装');
includes(r5.reason, '未定义的动画', '拒装原因应指向未定义动画');
includes(r5.reason, 'no_such_anim', '拒装原因应点名动画');

// ---- 8. 声明 preview 但文件缺失：允许安装（preview 是可选增强），缩略图为 null ----
const noPreview = copyExample('no-preview');
fs.rmSync(path.join(noPreview, 'preview.svg'));
const r6 = mgr.installPackage(zipDir(noPreview, path.join(work, 'no-preview.mrpet')));
ok(r6.ok === true, 'preview 文件缺失不应阻塞安装（只给 warning）：' + (r6.reason || ''));
ok(mgr.readPreview('community.fox.demo') === null, 'preview 文件缺失时缩略图返回 null');

// ---- 9. 不能覆盖内置宠物 ----
const builtinId = copyExample('builtin-id');
editJson(path.join(builtinId, 'manifest.json'), (doc) => { doc.id = 'official.cat.default'; });
const r7 = mgr.installPackage(zipDir(builtinId, path.join(work, 'builtin-id.mrpet')));
ok(r7.ok === false, '内置 id 的包应被拒装');
includes(r7.reason, '不能覆盖内置宠物', '拒装原因应说明不能覆盖内置');

// ---- 收尾 ----
fs.rmSync(tmpRoot, { recursive: true, force: true });
console.log(`v0.6.0 安装期检查：${pass} 项通过，${fails.length} 项失败`);
if (fails.length) {
  fails.forEach((f) => console.log('  ✗ ' + f));
  process.exitCode = 1;
} else {
  console.log('  示例包、安装拦截、预览图、临时目录清理均符合预期');
  console.log('PASS ' + pass);   // release_check.py 靠这行计数
}
// release_check.py 用 electron.exe 跑全部脚本；纯 node 脚本必须自己退出，
// 否则 Electron 会挂着等窗口。
if (process.versions && process.versions.electron) {
  try { require('electron').app.quit(); } catch (_) { /* 已在纯 node 环境 */ }
}
