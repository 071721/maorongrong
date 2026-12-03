#!/usr/bin/env node
'use strict';
// EPIPE 防护：输出管道被关掉时 console.log 会抛 EPIPE，把 Electron 主进程的错误弹窗顶出来。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6.0 Batch 5 回归：声明式适配器 + 动态容器 + PetHost 分流。
   起一个隐藏窗口加载「共享常量 + 核心 + 声明式全家桶」，用真的 PetHost 走一遍：
     A. 动态容器：没有静态画布时由适配器自建，切换时旧容器一起摘掉
     B. 装载：SVG 清洗后挂上、部位索引正确、动画按帧动起来
     C. 行为：事件转移、one-shot 自动回 next、演示 play/stop
     D. 失败与回滚：坏 SVG / 未知适配器 → 回滚上一只并如实回报
     E. 销毁：容器、场景、引擎一起清干净
   用法：electron tools/v060_declarative_adapter_check.js */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const ROOT = path.join(__dirname, '..');
let pass = 0;
const fails = [];
function ok(cond, msg) { if (cond) pass += 1; else fails.push(msg); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-v060-adapter-'));
const pageFile = path.join(tmp, 'page.html');
const fileUrl = (p) => 'file:///' + p.replace(/\\/g, '/');
const S = (rel) => `<script src="${fileUrl(path.join(ROOT, rel))}"></script>`;

// Batch 6：用 examples/pet-package-fox-demo 的原始文件做一次端到端装载
const FOX_DIR = path.join(ROOT, 'examples', 'pet-package-fox-demo');
const fox = {
  appearanceText: fs.readFileSync(path.join(FOX_DIR, 'pet.svg'), 'utf8'),
  animationsDoc: JSON.parse(fs.readFileSync(path.join(FOX_DIR, 'animations.json'), 'utf8')),
  behaviorDoc: JSON.parse(fs.readFileSync(path.join(FOX_DIR, 'behaviors.json'), 'utf8')),
  manifest: JSON.parse(fs.readFileSync(path.join(FOX_DIR, 'manifest.json'), 'utf8'))
};
// 把示例包原文件塞进页面：base64 包一层，彻底避开 </script> 之类的转义坑
const FOX_B64 = Buffer.from(JSON.stringify(fox), 'utf8').toString('base64');

fs.writeFileSync(pageFile, `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;width:400px;height:400px;overflow:hidden}
.pet-stage{position:absolute;inset:0}</style></head><body>
<div id="err" style="display:none"></div>
${S('src/shared/event-types.js')}
${S('src/shared/declarative-limits.js')}
${S('src/shared/animation-schema.js')}
${S('src/shared/behavior-schema.js')}
${S('src/renderer/core/event-bus.js')}
${S('src/renderer/core/animation-scheduler.js')}
${S('src/renderer/core/pet-runtime.js')}
${S('src/renderer/adapters/declarative/transform-controller.js')}
${S('src/renderer/adapters/declarative/svg-sanitizer.js')}
${S('src/renderer/adapters/declarative/svg-scene.js')}
${S('src/renderer/adapters/declarative/defaults.js')}
${S('src/renderer/adapters/declarative/animation-engine.js')}
${S('src/renderer/adapters/declarative/behavior-engine.js')}
${S('src/renderer/adapters/declarative/declarative-svg-adapter.js')}
${S('src/renderer/core/animation-source.js')}
${S('src/renderer/core/pet-host.js')}
<script>window.__FOX = JSON.parse(decodeURIComponent(escape(atob("${FOX_B64}"))));</script>
</body></html>`, 'utf8');

const pageTest = String.raw`
(async () => {
  const P = [], F = [];
  const ck = (c, m) => { if (c) P.push(m); else F.push(m); };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">'
    + '<g data-part="root"><g data-part="body"><rect x="60" y="100" width="80" height="80"/></g>'
    + '<g data-part="tail"><path d="M60 140 L30 120"/></g>'
    + '<g data-part="head"><circle cx="100" cy="80" r="40"/></g></g></svg>';
  const ANIMS = { version: 1, animations: {
    idle: { durationMs: 1000, loop: 'loop', tracks: [
      { part: 'tail', keyframes: [{ at: 0, rotate: 0 }, { at: 0.5, rotate: 12 }, { at: 1, rotate: 0 }] }] },
    typing: { durationMs: 400, loop: 'loop', tracks: [
      { part: 'head', keyframes: [{ at: 0, translateY: 0 }, { at: 1, translateY: 3 }] }] },
    happy: { durationMs: 300, loop: 'once', tracks: [
      { part: 'body', keyframes: [{ at: 0, scaleX: 1, scaleY: 1 }, { at: 1, scaleX: 1.15, scaleY: 0.9 }] }] }
  } };
  const TREE = { version: 1, initial: 'idle', states: {
    idle: { animation: 'idle' },
    typing: { animation: 'typing', timeout: { afterMs: 1500, to: 'idle' } },
    happy: { animation: 'happy', once: true, next: 'idle' }
  }, transitions: [
    { from: '*', on: 'keyboard.activity', match: { state: 'down' }, to: 'typing' },
    { from: 'typing', on: 'pet.clicked', to: 'happy' }
  ] };
  const pkg = (id) => ({
    manifest: { id, name: id, version: '1.0.0', species: 'fox', runtime: { adapter: 'declarative-svg' },
      capabilities: ['keyboard.activity', 'mouse.interaction', 'mouse.position'],
      appearance: { entry: 'pet.svg', viewBox: '0 0 200 200' },
      animations: { idle: { entry: 'animations.json' } }, behaviors: { entry: 'behaviors.json' } },
    appearance: { ok: true, text: SVG, viewBox: '0 0 200 200' },
    animations: { ok: true, doc: ANIMS },
    behaviorTree: { ok: true, doc: TREE },
    behaviors: null
  });

  const results = [];
  const cat = {
    getSettings(cb) { setTimeout(() => cb({}), 0); },
    onState() {}, onKeyError() {}, onEvent(cb) { cat._event = cb; },
    onPetLoad(cb) { cat._load = cb; },
    setInteractive() {}, openSettings() {}, dragBegin() {}, dragEnd() {},
    petLoadResult(r) { results.push(r); }
  };
  window.cat = cat;

  const host = new window.MRRPetHost();
  host.start();
  const step = (ms) => { if (host.animationSource) host.animationSource.update(ms); };
  const stageCount = () => document.querySelectorAll('.pet-stage').length;
  const svgOfStage = () => document.querySelector('.pet-stage svg');
  const node = (part) => document.querySelector('[data-part="' + part + '"]');

  // ---- A. 装载第一只（走 onPetLoad 的真实入口） ----
  cat._load(pkg('community.fox.demo'));
  await host._mountChain;
  await sleep(5);
  host.scheduler.stop();       // 手动推进帧，避免 rAF 与断言互相干扰

  ck(host.manifest && host.manifest.id === 'community.fox.demo', 'onPetLoad 应把 manifest 装进宿主');
  ck(stageCount() === 1, '动态容器应恰好一块（实际 ' + stageCount() + '）');
  const stage = document.querySelector('.pet-stage');
  ck(!!stage && stage.dataset.dynamic === '1', '容器应标记为动态（销毁时一起摘掉）');
  ck(!!svgOfStage(), '容器里应有 SVG');
  ck(host.animationSource && host.animationSource.getState().sourceType === 'declarative-svg',
    'AnimationSource 应是 declarative-svg 类型');
  const st0 = host.animationSource.getState();
  ck(st0.parts.length === 4, '部位索引应为 4（实际 ' + st0.parts.length + '）');
  ck(st0.behavior && st0.behavior.state === 'idle', '初始行为状态应为 idle');
  ck((st0.anim.playing || []).indexOf('idle') >= 0, '初始应播放 idle');

  // ---- B. 动画确实在动 ----
  const t0 = node('tail') ? node('tail').getAttribute('transform') : '';
  step(200); step(150);
  const t1 = node('tail') ? node('tail').getAttribute('transform') : '';
  step(120);
  const t2 = node('tail') ? node('tail').getAttribute('transform') : '';
  ck(!!t1 && t1 !== t0, 'tail 的姿态应随帧变化（' + t0 + ' → ' + t1 + '）');
  ck(t2 !== t1, '继续走帧 tail 姿态应继续变（' + t1 + ' → ' + t2 + '）');

  // ---- C. 行为：事件转移 ----
  cat._event({ type: 'keyboard.activity', payload: { name: 'a', state: 'down' } });
  const st1 = host.animationSource.getState();
  ck(st1.behavior.state === 'typing', '按键应转到 typing（实际 ' + st1.behavior.state + '）');
  ck((st1.anim.playing || []).indexOf('typing') >= 0, 'typing 状态应播 typing 动画');

  cat._event({ type: 'pet.clicked', payload: {} });
  const st2 = host.animationSource.getState();
  ck(st2.behavior.state === 'happy', '点击应转到 happy（实际 ' + st2.behavior.state + '）');
  ck(st2.anim.playing.indexOf('happy') >= 0, 'happy 应开始播');
  step(200); step(200); step(50);
  const st3 = host.animationSource.getState();
  ck(st3.behavior.state === 'idle', 'one-shot 播完应自动回 idle（实际 ' + st3.behavior.state + '）');

  // 冷却外的重复转移不炸
  cat._event({ type: 'mouse.moved', payload: { x: 1, y: 2 } });
  ck(host.animationSource.getState().behavior.state === 'idle', '无关事件不应改变状态');

  // ---- C2. 演示 play / stop ----
  ck(host.animationSource.play('happy') === true, '演示 play 应成功');
  ck(host.animationSource.getState().anim.playing.indexOf('happy') >= 0, '演示播放应生效');
  host.animationSource.stop();
  ck(host.animationSource.getState().behavior.state === 'idle', '演示 stop 后应回到行为初始状态');

  // ---- C3. 真示例包：examples/pet-package-fox-demo 原文件装载 ----
  const FOXSRC = window.__FOX;
  const declared = { idle: 'animations.json', typing: 'animations.json', happy: 'animations.json', sleep: 'animations.json', shake: 'animations.json' };
  const foxAnims = {};
  Object.keys(declared).forEach((n) => { foxAnims[n] = { type: 'declarative', entry: declared[n] }; });
  const foxPkg = {
    manifest: {
      id: 'community.fox.demo', name: 'Demo Fox', version: '1.0.0', species: 'fox',
      runtime: { adapter: 'declarative-svg' }, capabilities: ['keyboard.activity', 'mouse.interaction'],
      appearance: { type: 'svg', entry: 'pet.svg', viewBox: '0 0 200 200' },
      animations: foxAnims, behaviors: { entry: 'behaviors.json' }
    },
    appearance: { ok: true, text: FOXSRC.appearanceText, viewBox: '0 0 200 200' },
    animations: { ok: true, doc: FOXSRC.animationsDoc },
    behaviorTree: { ok: true, doc: FOXSRC.behaviorDoc },
    behaviors: null
  };
  const rFox = await host.mount(foxPkg.manifest, foxPkg);
  ck(rFox === true, '示例包应装载成功');
  const fst = host.animationSource.getState();
  ck(fst.parts.length === 6, '示例包应有 6 个部位（实际 ' + fst.parts.length + '）');
  ck(fst.behavior.state === 'idle', '示例包应从 idle 开始');
  ck((fst.anim.playing || []).indexOf('idle') >= 0, '示例包初始应播 idle');
  // idle 3200ms，0.9–0.94 是眨眼窗口；40ms 一帧必然扫到，眼睛 transform 会出现多种姿态
  const eye = node('eye-left');
  const eyeSet = new Set();
  for (let i = 0; i < 90; i += 1) { step(40); if (eye) eyeSet.add(eye.getAttribute('transform')); }
  ck(eyeSet.size >= 4, '示例包 idle 应驱动眼睛眨眼（姿态种类 ' + eyeSet.size + '）');
  cat._event({ type: 'keyboard.activity', payload: { name: 'a', state: 'down' } });
  ck(host.animationSource.getState().behavior.state === 'typing', '示例包按键应进 typing');
  cat._event({ type: 'pet.clicked', payload: {} });
  ck(host.animationSource.getState().behavior.state === 'happy', '示例包点击应进 happy');
  step(200); step(200); step(200); step(200); step(200); step(200);
  ck(host.animationSource.getState().behavior.state === 'idle',
    '示例包 happy 播完应回 idle（实际 ' + host.animationSource.getState().behavior.state
      + '，播放中 ' + (host.animationSource.getState().anim.playing || []).join(',') + '）');

  // ---- D. 失败：坏 SVG 应回滚上一只 ----
  const bad = pkg('community.fox.bad');
  bad.appearance = { ok: true, text: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>' };
  const rBad = await host.mount(bad.manifest, { appearance: bad.appearance, animations: bad.animations, behaviorTree: bad.behaviorTree });
  const last = results[results.length - 1];
  ck(rBad === false, '坏 SVG 装载应返回 false');
  ck(last && last.ok === false && last.rolledBack === true && last.activeId === 'community.fox.demo',
    '坏 SVG 应回滚并回报 activeId（实际 ' + JSON.stringify(last) + '）');
  ck(stageCount() === 1 && host.manifest.id === 'community.fox.demo', '回滚后应只剩上一只');
  ck(!!document.querySelector('.pet-stage svg'), '回滚后应仍有 SVG');

  // ---- D2. 未知适配器 ----
  const rUnknown = await host.mount({ id: 'community.ghost', runtime: { adapter: 'nope' }, capabilities: [] });
  const last2 = results[results.length - 1];
  ck(rUnknown === false, '未知适配器应返回 false');
  ck(last2 && last2.ok === false && last2.rolledBack === true && last2.activeId === 'community.fox.demo',
    '未知适配器应如实回报 rolledBack/activeId');

  // ---- D3. 切换第二只声明式宠物：旧动态容器要摘掉 ----
  const second = pkg('community.fox.demo2');
  const r2 = await host.mount(second.manifest, second);
  ck(r2 === true, '第二只声明式宠物应装载成功');
  ck(stageCount() === 1, '切换后应只有一块动态容器（实际 ' + stageCount() + '）');
  ck(host.manifest.id === 'community.fox.demo2', 'manifest 应换成第二只');
  ck(host.animationSource.getState().behavior.state === 'idle', '新宠物应从初始状态开始');

  // ---- E. 示例包切回：装完再切回来，动态容器不叠加、状态机从头开始 ----
  const FX = window.__FOX;
  const foxPkg2 = {
    manifest: FX.manifest,
    appearance: { ok: true, text: FX.appearanceText, viewBox: FX.manifest.appearance.viewBox },
    animations: { ok: true, doc: FX.animationsDoc },
    behaviorTree: { ok: true, doc: FX.behaviorDoc },
    behaviors: null
  };
  const rFox2 = await host.mount(foxPkg2.manifest, foxPkg2);
  ck(rFox2 === true, '切回示例包应装载成功');
  if (rFox2 === true) {
    host.scheduler.stop();
    const stf = host.animationSource.getState();
    ck(stf.parts.length === 6, '示例包部位应为 6（实际 ' + stf.parts.length + '）');
    ck(['root', 'body', 'head', 'tail', 'eye-left', 'eye-right']
      .every((p) => stf.parts.indexOf(p) >= 0), '示例包部位名齐全（实际 ' + stf.parts.join(',') + '）');
    ck(stf.behavior.state === 'idle', '示例包应从 idle 开始（实际 ' + stf.behavior.state + '）');
    ck((stf.anim.playing || []).indexOf('idle') >= 0, '示例包应播 idle');
    ck(stageCount() === 1, '切回示例包后应只有一块动态容器');
    cat._event({ type: 'keyboard.activity', payload: { name: 'k', state: 'down' } });
    ck(host.animationSource.getState().behavior.state === 'typing', '示例包按键盘应进 typing');
    ck(host.animationSource.play('shake') === true, '示例包应能演示 shake');
    host.animationSource.stop();
    ck(host.animationSource.getState().behavior.state === 'idle', '演示 shake 停掉后应回 idle');
  }

  // ---- G. 销毁 ----
  await host.runtime.destroy();
  if (host.animationSource) host.animationSource.destroy();
  ck(stageCount() === 0, '销毁后动态容器应被摘掉（实际 ' + stageCount() + '）');
  ck(!document.querySelector('svg'), '销毁后页面里不应残留 SVG');

  return { pass: P.length, fails: F };
})()
`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false, width: 420, height: 440,
    webPreferences: { offscreen: true, contextIsolation: false, nodeIntegration: false }
  });
  try {
    await win.loadFile(pageFile);
    const wrapped = '(function(){try{return (' + pageTest + ');}catch(e){'
      + 'return Promise.resolve({pass:0,fails:["页面异常：" + (e && (e.stack || e.message) || e)]});}})()';
    const res = await win.webContents.executeJavaScript(wrapped, true);
    pass += res.pass;
    (res.fails || []).forEach((f) => fails.push(f));
  } catch (e) {
    fails.push('页面断言执行失败：' + (e && e.message ? e.message : e));
    if (process.env.MR_DEBUG) console.log('[debug] pageFile=' + pageFile + ' kept');
  } finally {
    try { win.destroy(); } catch (_) { /* ignore */ }
    if (!process.env.MR_DEBUG) { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* ignore */ } }
  }

  console.log(`v060_declarative_adapter_check: ${pass} passed, ${fails.length} failed`);
  if (fails.length) {
    fails.forEach((f) => console.log('FAIL ' + f));
    app.exit(1);
    return;
  }
  console.log('PASS ' + pass);   // release_check.py 靠这行计数
  console.log('全部通过');
  app.exit(0);
});
