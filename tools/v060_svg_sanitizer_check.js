#!/usr/bin/env node
'use strict';
// EPIPE 防护：输出管道被关掉时 console.log 会抛 EPIPE，把 Electron 主进程的错误弹窗顶出来。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6.0 Batch 2 回归：SVG 清洗 + 场景 + 部位变换 + 主进程资源读取。
   两条线：
     渲染层  —— 起一个隐藏窗口加载最小 HTML（只带 limits / 变换 / 清洗 / 场景四个脚本），
                在页面里跑白名单、体积、结构、销毁等断言；
     主进程  —— 真建一个 PetPackageManager，塞一个声明式宠物包，测 readAppearance。
   用法：electron tools/v060_svg_sanitizer_check.js */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const ROOT = path.join(__dirname, '..');
let pass = 0;
const fails = [];
function ok(cond, msg) { if (cond) pass += 1; else fails.push(msg); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-v060-svg-'));
const pageFile = path.join(tmp, 'page.html');
const fileUrl = (p) => 'file:///' + p.replace(/\\/g, '/');

fs.writeFileSync(pageFile, `<!doctype html><html><head><meta charset="utf-8">
<style>body{margin:0;width:400px;height:500px;overflow:hidden}</style></head><body>
<script src="${fileUrl(path.join(ROOT, 'src/shared/declarative-limits.js'))}"></script>
<script src="${fileUrl(path.join(ROOT, 'src/renderer/adapters/declarative/transform-controller.js'))}"></script>
<script src="${fileUrl(path.join(ROOT, 'src/renderer/adapters/declarative/svg-sanitizer.js'))}"></script>
<script src="${fileUrl(path.join(ROOT, 'src/renderer/adapters/declarative/svg-scene.js'))}"></script>
</body></html>`, 'utf8');

// ---- 页面内断言（作为字符串注入执行） ----
const pageTest = String.raw`
(() => {
  const R = window.MRRSvg;
  const P = [], F = [];
  const ck = (c, m) => { if (c) P.push(m); else F.push(m); };
  const bad = (svg, needle, label) => {
    const r = R.sanitize(svg, {});
    ck(r.ok === false && String(r.error).indexOf(needle) >= 0, label + '（实际：' + (r.ok ? 'ok' : r.error) + '）');
  };
  const wrap = (inner, attrs) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"' + (attrs || '') + '>' + inner + '</svg>';

  const legal = wrap(
    '<g id="pet-root" data-part="root">' +
      '<g id="tail" data-part="tail"><path d="M0 0 L10 10"/></g>' +
      '<g id="body" data-part="body"><ellipse cx="200" cy="260" rx="80" ry="90"/></g>' +
      '<g id="head" data-part="head">' +
        '<circle id="eye-left" data-part="eye-left" cx="180" cy="160" r="6"/>' +
        '<circle id="eye-right" data-part="eye-right" cx="220" cy="160" r="6"/>' +
      '</g>' +
    '</g>'
  );

  // 1. 合法 SVG
  const r1 = R.sanitize(legal, {});
  ck(r1.ok === true, '合法分层 SVG 应通过（实际：' + (r1.ok ? 'ok' : r1.error) + '）');
  ck(r1.ok && r1.parts && r1.parts.tail && r1.parts['eye-left'], '应变出 tail / eye-left 部位索引');
  ck(r1.ok && r1.viewBox === '0 0 400 400', 'viewBox 应保留');
  ck(r1.ok && r1.root.namespaceURI === 'http://www.w3.org/2000/svg', '重建节点应属于 SVG 命名空间');
  ck(r1.ok && r1.stats.parts === 6, '部位数应为 6（实际：' + (r1.ok ? r1.stats.parts : '-') + '）');

  // 2. 拒绝式规则
  bad(wrap('<script>alert(1)</script>'), 'script', 'script 元素应被拒');
  bad(wrap('<foreignObject><div>x</div></foreignObject>'), 'foreignObject', 'foreignObject 应被拒');
  bad(wrap('<g data-part="body" onload="x()"/>'), 'onload', 'onload 事件属性应被拒');
  bad(wrap('<g data-part="body"><use href="https://evil.example/x.svg#a"/></g>'), '外部', '外部 URL 应被拒');
  bad(wrap('<g data-part="body"><use href="javascript:alert(1)"/></g>'), '协议', 'javascript: 应被拒');
  bad(wrap('<g data-part="body" fill="url(http://evil/x)"/>'), 'url()', '外部 url() 应被拒');
  bad(wrap('<g data-part="body" style="fill:red"/>'), 'style', 'style 属性应被拒');
  bad(wrap('<style>g{fill:red}</style>'), 'style', 'style 元素应被拒');
  bad(wrap('<animate attributeName="x"/>'), 'animate', 'SMIL animate 应被拒');
  bad(wrap('<text x="1" y="1">hi</text>'), 'text', 'text 元素应被拒（第一版不开放文字）');
  bad(wrap('<iframe src="x"/>'), 'iframe', 'iframe 应被拒');
  bad(wrap('<image href="a.png"/>'), 'image', 'image 元素应被拒');

  // 3. 内部 use 允许
  const okUse = R.sanitize(wrap('<defs><path id="p1" d="M0 0 L5 5"/></defs><g data-part="body"><use href="#p1"/></g>'), {});
  ck(okUse.ok === true, '内部 use（#id）应通过');

  // 4. 资源上限
  bad(wrap('<path d="' + 'M0 0 '.repeat(30000) + '"/>'), 'd 超过', 'path d 超长应被拒');
  const many = wrap('<g data-part="body">' + '<rect x="0" y="0" width="1" height="1"/>'.repeat(5001) + '</g>');
  bad(many, '节点数', '节点数超过 5000 应被拒');
  let deep = '<g data-part="body">';
  for (let i = 0; i < 40; i += 1) deep += '<g>';
  deep += '<path d="M0 0"/>' + '</g>'.repeat(40) + '</g>';
  bad(wrap(deep), '嵌套', '嵌套超过 32 层应被拒');
  let manyParts = '';
  for (let i = 0; i < 101; i += 1) manyParts += '<g data-part="p' + i + '"/>';
  bad(wrap(manyParts), '部位数量', '部位超过 100 应被拒');
  const huge = wrap('') + '<!--' + 'x'.repeat(2 * 1024 * 1024) + '-->';
  bad(huge, '上限', '超过 2MB 应被拒');

  // 5. 文本节点不进入结果
  const rText = R.sanitize(wrap('<g data-part="body">hello<path d="M0 0"/></g>'), {});
  ck(rText.ok && rText.root.textContent.indexOf('hello') < 0, 'SVG 里的裸文本应被丢弃');

  // 6. 场景：索引 / 变换 / 透明度 / 销毁
  const s = new R.SvgScene(null, r1);
  ck(!!s.el && s.el.className === 'pet-stage', '不传容器时应自建 .pet-stage 舞台');
  ck(s.el.querySelector('svg') === s.root, 'SVG 根节点应挂进舞台');
  ck(s.partNames().length === 6 && s.hasPart('tail') && !s.hasPart('nope'), '部位索引应可用');
  s.setPivot('tail', { x: 330, y: 250 });
  s.setPart('tail', { rotate: 8 });
  const t1 = s.parts.tail.node.getAttribute('transform');
  ck(t1 === 'rotate(8 330 250)', '旋转应围绕锚点（实际：' + t1 + '）');
  s.setPart('tail', { rotate: 0, translateY: -3 });
  ck(s.parts.tail.node.getAttribute('transform') === 'translate(0 -3)', '平移应覆盖上一条旋转');
  s.setPart('tail', { opacity: 0.5 });
  ck(s.parts.tail.node.getAttribute('opacity') === '0.5', '透明度应写到节点');
  s.resetPart('tail');
  const tailNode = s.parts.tail.node;
  ck(!tailNode.getAttribute('transform') && !tailNode.getAttribute('opacity'), 'reset 后 transform / opacity 都应移除');
  ck(s.setPart('nope', { rotate: 1 }) === false, '不存在的部位返回 false');
  const rootBefore = s.root;
  s.destroy();
  ck(s.root === null && s.partNames().length === 0, 'destroy 后引用应清空');
  ck(!rootBefore.parentNode, 'destroy 后 SVG 应离开 DOM');
  ck(!document.querySelector('.pet-stage'), 'destroy 后自建舞台应被移除');
  let threw = false;
  try { s.destroy(); } catch (e) { threw = true; }
  ck(threw === false, '重复 destroy 不应抛错');

  // 7. 外部容器：只清内容，不动容器
  const host = document.createElement('div');
  host.id = 'host-stage';
  document.body.appendChild(host);
  const s2 = new R.SvgScene(host, R.sanitize(legal, {}));
  ck(host.querySelector('svg') === s2.root, '外部容器应接收 SVG');
  s2.destroy();
  ck(host.parentNode === document.body && host.children.length === 0, '销毁后外部容器应保留且为空');
  host.remove();

  return { pass: P.length, fails: F };
})()
`;

// ---- 主进程侧：真实宠物包资源读取 ----
function mainSideCheck() {
  const { PetPackageManager } = require('../src/main/pet-package-manager');
  const userData = path.join(tmp, 'userData');
  const petDir = path.join(userData, 'pets', 'community.fox.red');
  fs.mkdirSync(petDir, { recursive: true });
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><g data-part="body"><path d="M0 0"/></g></svg>';
  fs.writeFileSync(path.join(petDir, 'appearance.svg'), svg, 'utf8');
  fs.writeFileSync(path.join(petDir, 'animations.json'), '{"version":1,"animations":{}}', 'utf8');
  fs.writeFileSync(path.join(petDir, 'behaviors.json'), '{"version":1,"states":{}}', 'utf8');
  fs.writeFileSync(path.join(petDir, 'manifest.json'), JSON.stringify({
    manifestVersion: 1, schemaVersion: 3, id: 'community.fox.red',
    name: { 'zh-CN': '赤狐' }, version: '1.0.0', species: 'fox', author: 'Community',
    runtime: { adapter: 'declarative-svg', minVersion: '0.6.0' },
    appearance: { type: 'svg', entry: 'appearance.svg', viewBox: '0 0 400 400' },
    animations: { idle: { type: 'declarative', entry: 'animations.json' } },
    behaviors: { entry: 'behaviors.json' },
    capabilities: ['keyboard.activity']
  }), 'utf8');

  const pm = new PetPackageManager(userData);
  pm.scan();
  const rec = pm.get('community.fox.red');
  ok(!!rec, '主进程应扫到声明式宠物包');

  const app1 = pm.readAppearance('community.fox.red');
  ok(app1 && app1.ok === true, 'readAppearance 应返回外观（实际：' + JSON.stringify(app1 && app1.error) + '）');
  ok(app1 && app1.text === svg, 'readAppearance 应原样返回 SVG 文本');
  ok(app1 && app1.viewBox === '0 0 400 400', 'readAppearance 应带回 viewBox');
  ok(pm.readAppearance('official.cat.default') === null, '内置宠物不应返回外观（走静态画布）');

  // 越界：直接改登记里的 entry，模拟坏包
  if (rec) {
    const backup = rec.manifest.appearance.entry;
    rec.manifest.appearance.entry = '../escape.svg';
    const app2 = pm.readAppearance('community.fox.red');
    ok(app2 && app2.ok === false && /越界/.test(app2.error), '越界 entry 应被拒');
    rec.manifest.appearance.entry = 'missing.svg';
    const app3 = pm.readAppearance('community.fox.red');
    ok(app3 && app3.ok === false && /读取失败/.test(app3.error), '文件不存在应报读取失败');
    rec.manifest.appearance.entry = backup;
  }

  // 超限文件：3MB
  fs.writeFileSync(path.join(petDir, 'big.svg'), '<svg>' + 'x'.repeat(3 * 1024 * 1024) + '</svg>', 'utf8');
  if (rec) {
    const backup = rec.manifest.appearance.entry;
    rec.manifest.appearance.entry = 'big.svg';
    const app4 = pm.readAppearance('community.fox.red');
    ok(app4 && app4.ok === false && /上限/.test(app4.error), '超过 2MB 的外观应被拒');
    rec.manifest.appearance.entry = backup;
  }
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false, width: 420, height: 520,
    webPreferences: { offscreen: true, contextIsolation: false, nodeIntegration: false }
  });
  try {
    await win.loadFile(pageFile);
    // 包一层 try：页面里抛异常时把栈带回来，不然只有一句 "Script failed to execute"
    const wrapped = '(function(){try{return (' + pageTest + ');}catch(e){'
      + 'return {pass:0,fails:["页面异常：" + (e && (e.stack || e.message) || e)]};}})()';
    const res = await win.webContents.executeJavaScript(wrapped, true);
    pass += res.pass;
    res.fails.forEach((f) => fails.push(f));
    mainSideCheck();
  } catch (e) {
    fails.push('页面断言执行失败：' + (e && e.message ? e.message : e));
  } finally {
    try { win.destroy(); } catch (_) { /* ignore */ }
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  }

  console.log(`v060_svg_sanitizer_check: ${pass} passed, ${fails.length} failed`);
  if (fails.length) {
    fails.forEach((f) => console.log('FAIL ' + f));
    app.exit(1);
    return;
  }
  console.log('PASS ' + pass);   // release_check.py 靠这行计数
  console.log('全部通过');
  app.exit(0);
});
