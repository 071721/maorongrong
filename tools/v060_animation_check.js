#!/usr/bin/env node
'use strict';
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6.0 Batch 3 回归：动画格式 + 动画引擎 + 主进程读盘。
   三块：
     A. animation-schema 归一化（严格错 / 宽容修）
     B. AnimationEngine 播放（循环 / 一次性 / 乒乓 / 淡入 / 优先级 / 属性级覆盖）
     C. PetPackageManager.readAnimations（越界 / 超限 / 坏 JSON）
   引擎不碰 DOM，B 用假场景跑，所以整脚本不需要 BrowserWindow。
   用法：node tools/v060_animation_check.js */

const fs = require('fs');
const os = require('os');
const path = require('path');

const S = require('../src/shared/animation-schema.js');
const E = require('../src/renderer/adapters/declarative/animation-engine.js');

let pass = 0;
const fails = [];
function ok(cond, msg) { if (cond) pass += 1; else fails.push(msg); }
function near(a, b, eps, msg) {
  const d = Math.abs(Number(a) - Number(b));
  ok(d <= (eps == null ? 1e-6 : eps), `${msg}（实际 ${a}，期望 ${b}）`);
}
function hasWarn(r, needle) {
  return r.ok && (r.warnings || []).some((w) => String(w).indexOf(needle) >= 0);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-v060-anim-'));

// ---------- A. 格式归一化 ----------
function anim(over) {
  return Object.assign({ durationMs: 1000, loop: 'loop', tracks: [
    { part: 'tail', keyframes: [{ at: 0, rotate: 0 }, { at: 1, rotate: 10 }] }
  ] }, over || {});
}
function doc(anims, version) {
  return { version: version === undefined ? 1 : version, animations: anims };
}

const r1 = S.normalize(doc({ idle: anim() }));
ok(r1.ok, '合法动画文件应通过');
ok(r1.ok && r1.animations.idle.durationMs === 1000, 'durationMs 应保留');
ok(r1.ok && r1.animations.idle.loop === 'loop', 'loop 应保留');
ok(r1.ok && r1.animations.idle.tracks[0].keys.join(',') === 'rotate', '轨道只认点过名的属性（rotate）');
ok(r1.ok && r1.animations.idle.tracks[0].keyframes.length === 2, '关键帧数应保留');

ok(!S.normalize(doc({ idle: anim() }, 2)).ok, 'version 2 应被拒');
ok(String(S.normalize(doc({ idle: anim() }, 2)).error).indexOf('版本') >= 0, '版本错误应说明版本');
ok(!S.normalize({ version: 1 }).ok, '缺 animations 应被拒');
ok(!S.normalize({ version: 1, animations: {} }).ok, '空 animations 应被拒');
const many = {};
for (let i = 0; i < 65; i += 1) many['a' + i] = anim();
ok(String(S.normalize(doc(many)).error).indexOf('上限') >= 0, '超过 64 条动画应被拒');
ok(!S.normalize(doc({ idle: { tracks: anim().tracks } })).ok, '缺 durationMs 应被拒');
ok(!S.normalize(doc({ idle: anim({ durationMs: 5 }) })).ok, 'durationMs 太小应被拒');
ok(!S.normalize(doc({ idle: anim({ tracks: [] }) })).ok, '没有轨道应被拒');
const manyTracks = { part: 'tail', keyframes: [{ at: 0, rotate: 0 }] };
const tracks33 = [];
for (let i = 0; i < 33; i += 1) tracks33.push(manyTracks);
ok(String(S.normalize(doc({ idle: anim({ tracks: tracks33 }) })).error).indexOf('轨道') >= 0, '超过 32 条轨道应被拒');
ok(!S.normalize('{ 坏 JSON').ok, '坏 JSON 应被拒');

const rNoPart = S.normalize(doc({ idle: anim({ tracks: [
  { keyframes: [{ at: 0, rotate: 1 }] },
  { part: 'tail', keyframes: [{ at: 0, rotate: 0 }] }
] }) }));
ok(rNoPart.ok && rNoPart.animations.idle.tracks.length === 1, '缺 part 的轨道应被丢弃');
ok(hasWarn(rNoPart, 'part'), '缺 part 应给 warning');

const rNoKf = S.normalize(doc({ idle: anim({ tracks: [
  { part: 'head', keyframes: [] },
  { part: 'tail', keyframes: [{ at: 0, rotate: 0 }] }
] }) }));
ok(rNoKf.ok && rNoKf.animations.idle.tracks.length === 1, '没有关键帧的轨道应被丢弃');

const kf70 = [];
for (let i = 0; i < 70; i += 1) kf70.push({ at: i / 69, rotate: i });
const rTrim = S.normalize(doc({ idle: anim({ tracks: [{ part: 'tail', keyframes: kf70 }] }) }));
ok(rTrim.ok && rTrim.animations.idle.tracks[0].keyframes.length === 64, '关键帧超过 64 应截断');
ok(hasWarn(rTrim, '64'), '截断应给 warning');

const rBadAt = S.normalize(doc({ idle: anim({ tracks: [{ part: 'tail', keyframes: [
  { at: -0.1, rotate: 1 }, { at: 2, rotate: 2 }, { at: 0.5, rotate: 3 }
] }] }) }));
ok(rBadAt.ok && rBadAt.animations.idle.tracks[0].keyframes.length === 1, 'at 越界的关键帧应被丢弃');
ok(!S.normalize(doc({ idle: anim({ tracks: [{ part: 'tail', keyframes: [{ at: 9, rotate: 1 }] }] }) })).ok,
  '全部关键帧越界应判错');

const rEase = S.normalize(doc({ idle: anim({ tracks: [{ part: 'tail', keyframes: [
  { at: 0, rotate: 0, easing: 'bounce' }, { at: 1, rotate: 1 }
] }] }) }));
ok(rEase.ok && rEase.animations.idle.tracks[0].keyframes[0].easing === 'linear', '未知 easing 应回落 linear');
ok(hasWarn(rEase, 'easing'), '未知 easing 应给 warning');

const rLoop = S.normalize(doc({ idle: anim({ loop: 'reverse' }) }));
ok(rLoop.ok && rLoop.animations.idle.loop === 'loop', '未知 loop 应回落 loop');
ok(hasWarn(rLoop, 'loop'), '未知 loop 应给 warning');

const rKey = S.normalize(doc({ idle: anim({ tracks: [{ part: 'tail', keyframes: [
  { at: 0, rotate: 0, blur: 3 }, { at: 1, rotate: 1 }
] }] }) }));
ok(rKey.ok && rKey.animations.idle.tracks[0].keys.indexOf('blur') < 0, '未知属性应被忽略');
ok(hasWarn(rKey, 'blur'), '未知属性应给 warning');

const rOp = S.normalize(doc({ idle: anim({ tracks: [{ part: 'tail', keyframes: [
  { at: 0, opacity: 2 }, { at: 1, opacity: 1 }
] }] }) }));
ok(rOp.ok && rOp.animations.idle.tracks[0].keyframes[0].opacity === 1, 'opacity 超区间应夹到 1');

const rSort = S.normalize(doc({ idle: anim({ tracks: [{ part: 'tail', keyframes: [
  { at: 1, rotate: 10 }, { at: 0, rotate: 0 }
] }] }) }));
ok(rSort.ok && rSort.animations.idle.tracks[0].keyframes[0].at === 0, '乱序关键帧应自动排序');

const rCarry = S.normalize(doc({ idle: anim({ tracks: [{ part: 'tail', keyframes: [
  { at: 0, rotate: 5 }, { at: 1, translateY: 2 }
] }] }) }));
ok(rCarry.ok && rCarry.animations.idle.tracks[0].keyframes[1].rotate === 5, '后一帧没写的属性应沿用上一帧');

const rFirst = S.normalize(doc({ idle: anim({ tracks: [{ part: 'tail', keyframes: [
  { at: 0, rotate: 5 }, { at: 1, rotate: 6 }
] }] }) }));
ok(rFirst.ok && rFirst.animations.idle.tracks[0].keyframes[0].translateX === 0, '首帧缺失属性应用默认值 0');
ok(rFirst.ok && rFirst.animations.idle.tracks[0].keyframes[0].scaleX === 1, '首帧缺失 scaleX 应用默认值 1');

const rDup = S.normalize(doc({ idle: anim({ tracks: [{ part: 'tail', keyframes: [
  { at: 0.5, rotate: 1 }, { at: 0.5, rotate: 2 }, { at: 1, rotate: 3 }
] }] }) }));
ok(rDup.ok && hasWarn(rDup, '重复'), '重复 at 应给 warning');

const rPivot = S.normalize(doc({ idle: anim({ tracks: [{ part: 'tail', pivot: { x: 3, y: 4 },
  keyframes: [{ at: 0, rotate: 0 }, { at: 1, rotate: 9 }] }] }) }));
ok(rPivot.ok && rPivot.animations.idle.tracks[0].pivot.x === 3, 'pivot 应保留');

ok(S.normalize(doc({ Idle: anim() })).ok, '不规范动画名只警告不拦');
ok(hasWarn(S.normalize(doc({ Idle: anim() })), '命名规范'), '不规范动画名应给 warning');
ok(S.normalize(JSON.stringify(doc({ idle: anim() }))).ok, '字符串输入应可用');

// ---------- B. 引擎 ----------
function makeScene(parts) {
  const st = {};
  parts.forEach((p) => { st[p] = { translateX: 0, translateY: 0, rotate: 0, scaleX: 1, scaleY: 1, opacity: 1 }; });
  return {
    pivots: {}, resets: [],
    hasPart(p) { return !!st[p]; },
    setPart(p, patch) { if (!st[p]) return false; Object.assign(st[p], patch); return true; },
    setPivot(p, pv) { this.pivots[p] = pv; return true; },
    resetPart(p) { if (!st[p]) return false; st[p] = { translateX: 0, translateY: 0, rotate: 0, scaleX: 1, scaleY: 1, opacity: 1 }; this.resets.push(p); return true; },
    get(p) { return st[p]; }
  };
}

// 引擎单帧 dt 有 200ms 上限（防止窗口卡顿后动画一下跳过去），
// 所以测试里要走「多帧推进」，不能一次给 500ms 就当走了 500ms。
function advance(eng, ms, step) {
  const s = step || 50;
  let left = ms;
  while (left > 0) { const d = Math.min(s, left); eng.update(d); left -= d; }
}

near(E.ease('ease-in', 0.5), 0.25, 1e-9, 'ease-in 0.5 应为 0.25');
near(E.ease('ease-out', 0.5), 0.75, 1e-9, 'ease-out 0.5 应为 0.75');
near(E.ease('ease-in-out', 0.5), 0.5, 1e-9, 'ease-in-out 0.5 应为 0.5');
near(E.ease('unknown', 0.5), 0.5, 1e-9, '未知 easing 应为线性');

{
  const sc = makeScene(['tail', 'head']);
  const eng = new E.AnimationEngine(sc, { fadeMs: 0 });
  const r = eng.load(doc({ idle: anim() }));
  ok(r.ok && r.names.length === 1, '引擎 load 应返回动画名');
  ok(eng.play('nope') === false, '播放不存在的动画应返回 false');
  ok(eng.play('idle') === true, '播放存在的动画应返回 true');
  eng.update(0);
  near(sc.get('tail').rotate, 0, 1e-6, 't=0 应取首帧');
  advance(eng, 500);
  near(sc.get('tail').rotate, 5, 1e-6, 't=0.5 应插到中点');
  advance(eng, 500);
  near(sc.get('tail').rotate, 0, 1e-6, 'loop 一圈后应回到首帧');
  ok(eng.getState().playing.indexOf('idle') >= 0, 'getState 应显示正在播');
  ok(eng.stop('idle') === true, 'stop 正在播的动画应返回 true');
  ok(sc.get('tail').rotate === 0, 'stop 后部位应复位');
  ok(eng.stop('idle') === false, 'stop 没在播的动画应返回 false');
  eng.destroy();
  ok(eng.destroy() === true, '重复 destroy 应幂等');
  ok(eng.getState().destroyed === true, 'destroy 后状态应标记销毁');
  ok((() => { try { eng.update(16); return true; } catch (_) { return false; } })(), 'destroy 后 update 不应抛错');
}

{
  // pingpong：1.5 个周期 = 回程一半
  const sc = makeScene(['tail']);
  const eng = new E.AnimationEngine(sc, { fadeMs: 0 });
  eng.load(doc({ sway: { durationMs: 1000, loop: 'pingpong', tracks: [
    { part: 'tail', keyframes: [{ at: 0, rotate: 0 }, { at: 1, rotate: 10 }] }
  ] } }));
  eng.play('sway');
  advance(eng, 1500);
  near(sc.get('tail').rotate, 5, 1e-6, 'pingpong 回程中点应为 5');
  advance(eng, 500);
  near(sc.get('tail').rotate, 0, 1e-6, 'pingpong 一个完整来回应回 0');
  eng.destroy();
}

{
  // once：播完自动摘掉、回调一次、部位复位
  const sc = makeScene(['tail']);
  let done = 0, doneName = null;
  const eng = new E.AnimationEngine(sc, { fadeMs: 0, onDone: (n) => { done += 1; doneName = n; } });
  eng.load(doc({ shake: { durationMs: 200, loop: 'once', tracks: [
    { part: 'tail', keyframes: [{ at: 0, rotate: 0 }, { at: 1, rotate: 20 }] }
  ] } }));
  eng.play('shake');
  advance(eng, 100);
  near(sc.get('tail').rotate, 10, 1e-6, 'once 中点应插值');
  advance(eng, 150);
  ok(done === 1 && doneName === 'shake', 'once 播完应回调一次');
  ok(eng.getState().playing.length === 0, 'once 播完应自动摘掉');
  near(sc.get('tail').rotate, 0, 1e-6, 'once 播完部位应回到默认');
  advance(eng, 100);
  ok(done === 1, 'once 不应重复回调');
  eng.destroy();
}

{
  // dt 夹紧：一次给 1000ms 也只能走 200ms
  const sc = makeScene(['tail']);
  const eng = new E.AnimationEngine(sc, { fadeMs: 0 });
  eng.load(doc({ shake: { durationMs: 400, loop: 'once', tracks: [
    { part: 'tail', keyframes: [{ at: 0, rotate: 0 }, { at: 1, rotate: 40 }] }
  ] } }));
  eng.play('shake');
  eng.update(1000);
  near(sc.get('tail').rotate, 20, 1e-6, '单帧 dt 应夹到 200ms');
  ok(eng.getState().playing.length === 1, 'dt 夹紧后 once 不应被一下跳完');
  eng.destroy();
}

{
  // 淡入：切换动画时先停在上一个姿态，120ms 后到新动画
  const sc = makeScene(['tail']);
  const eng = new E.AnimationEngine(sc, { fadeMs: 120 });
  eng.load(doc({
    a: { durationMs: 1000, loop: 'loop', tracks: [{ part: 'tail', keyframes: [{ at: 0, rotate: 10 }] }] },
    b: { durationMs: 1000, loop: 'loop', tracks: [{ part: 'tail', keyframes: [{ at: 0, rotate: 20 }] }] }
  }));
  eng.play('a');
  eng.update(0);
  near(sc.get('tail').rotate, 10, 1e-6, 'A 应先生效');
  eng.play('b');
  eng.update(0);
  near(sc.get('tail').rotate, 10, 1e-6, '切换瞬间应还停在上一个姿态');
  ok(eng.getState().fading === true, '切换中应标记 fading');
  advance(eng, 120);
  near(sc.get('tail').rotate, 20, 1e-6, '淡入结束应到位');
  ok(eng.getState().fading === false, '淡入结束应清除 fading');
  eng.destroy();
}

{
  // 优先级 + 属性级覆盖
  const sc = makeScene(['tail', 'head']);
  const eng = new E.AnimationEngine(sc, { fadeMs: 0 });
  eng.load(doc({
    idle: { durationMs: 1000, loop: 'loop', tracks: [
      { part: 'tail', keyframes: [{ at: 0, rotate: 10 }] },
      { part: 'head', keyframes: [{ at: 0, rotate: 7 }] }
    ] },
    wag: { durationMs: 2000, loop: 'once', tracks: [
      { part: 'tail', keyframes: [{ at: 0, rotate: 20 }] },
      { part: 'head', keyframes: [{ at: 0, translateY: -3 }] }
    ] }
  }));
  eng.play('idle');
  eng.update(0);
  near(sc.get('tail').rotate, 10, 1e-6, '先播 idle 应生效');
  eng.play('wag');
  eng.update(0);
  near(sc.get('tail').rotate, 20, 1e-6, 'once 应压过 loop（同属性）');
  near(sc.get('head').rotate, 7, 1e-6, 'once 没点名的属性应保留 loop 的 rotate');
  near(sc.get('head').translateY, -3, 1e-6, 'once 点名的属性应生效');
  eng.destroy();
}

{
  // 不存在的部位：整条轨道丢，其它轨道照常
  const sc = makeScene(['tail']);
  const eng = new E.AnimationEngine(sc, { fadeMs: 0 });
  const r = eng.load(doc({ idle: { durationMs: 1000, loop: 'loop', tracks: [
    { part: 'ghost', keyframes: [{ at: 0, rotate: 5 }] },
    { part: 'tail', keyframes: [{ at: 0, rotate: 6 }] }
  ] } }));
  ok(r.ok && r.names.indexOf('idle') >= 0, '有可用轨道的动画应保留');
  ok(eng.warnings.some((w) => w.indexOf('ghost') >= 0), '不存在的部位应给 warning');
  eng.play('idle');
  eng.update(0);
  near(sc.get('tail').rotate, 6, 1e-6, '其余轨道应正常播放');
  eng.destroy();
}

{
  // pivot 与非法-动画整体被跳过
  const sc = makeScene(['tail']);
  const eng = new E.AnimationEngine(sc, { fadeMs: 0 });
  eng.load(doc({
    idle: { durationMs: 1000, loop: 'loop', tracks: [
      { part: 'tail', pivot: { x: 1, y: 2 }, keyframes: [{ at: 0, rotate: 0 }, { at: 1, rotate: 5 }] }
    ] },
    ghostOnly: { durationMs: 1000, loop: 'loop', tracks: [{ part: 'nope', keyframes: [{ at: 0, rotate: 1 }] }] }
  }));
  ok(sc.pivots.tail && sc.pivots.tail.x === 1, 'pivot 应传给场景');
  ok(eng.play('ghostOnly') === false, '没有任何可用轨道的动画应被跳过');
  const bad = eng.load({ version: 9, animations: {} });
  ok(bad.ok === false && bad.error, '引擎 load 非法文件应返回错误');
  eng.destroy();
}

// ---------- C. 主进程 readAnimations ----------
{
  const { PetPackageManager } = require('../src/main/pet-package-manager');
  const userData = path.join(tmp, 'userData');
  const petDir = path.join(userData, 'pets', 'community.fox.anim');
  fs.mkdirSync(petDir, { recursive: true });
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><g data-part="body"><path d="M0 0"/></g></svg>';
  const anims = JSON.stringify(doc({ idle: anim() }));
  fs.writeFileSync(path.join(petDir, 'appearance.svg'), svg, 'utf8');
  fs.writeFileSync(path.join(petDir, 'animations.json'), anims, 'utf8');
  fs.writeFileSync(path.join(petDir, 'behaviors.json'), '{"version":1,"states":{}}', 'utf8');
  fs.writeFileSync(path.join(petDir, 'manifest.json'), JSON.stringify({
    manifestVersion: 1, schemaVersion: 3, id: 'community.fox.anim',
    name: { 'zh-CN': '赤狐' }, version: '1.0.0', species: 'fox', author: 'Community',
    runtime: { adapter: 'declarative-svg', minVersion: '0.6.0' },
    appearance: { type: 'svg', entry: 'appearance.svg', viewBox: '0 0 400 400' },
    animations: { idle: { type: 'declarative', entry: 'animations.json' } },
    behaviors: { entry: 'behaviors.json' },
    capabilities: []
  }), 'utf8');

  const pm = new PetPackageManager(userData);
  pm.scan();
  const rec = pm.get('community.fox.anim');
  ok(!!rec, '主进程应扫到声明式宠物包');

  const r = pm.readAnimations('community.fox.anim');
  ok(r && r.ok === true, 'readAnimations 应返回动画定义（实际：' + (r && r.error) + '）');
  ok(r && r.doc && r.doc.animations && !!r.doc.animations.idle, 'readAnimations 应带回 idle');
  ok(r && r.entries && r.entries.length === 1, 'readAnimations 应列出读过的 entry');
  ok(pm.readAnimations('official.cat.default') === null, '内置宠物不应返回动画定义');

  if (rec) {
    const saved = rec.manifest.animations.idle.entry;
    rec.manifest.animations.idle.entry = '../evil.json';
    const rEsc = pm.readAnimations('community.fox.anim');
    ok(rEsc && rEsc.ok === false && String(rEsc.error).indexOf('越界') >= 0, '动画路径越界应被拒');
    rec.manifest.animations.idle.entry = saved;
  }

  fs.writeFileSync(path.join(petDir, 'animations.json'), ' '.repeat(300 * 1024), 'utf8');
  const rBig = pm.readAnimations('community.fox.anim');
  ok(rBig && rBig.ok === false && String(rBig.error).indexOf('上限') >= 0, '动画文件超大应被拒');

  fs.writeFileSync(path.join(petDir, 'animations.json'), '{ 坏', 'utf8');
  const rBad = pm.readAnimations('community.fox.anim');
  ok(rBad && rBad.ok === false && String(rBad.error).indexOf('读取失败') >= 0, '坏 JSON 应报读取失败');
}

// ---------- 结果 ----------
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* 清不掉不影响结论 */ }

console.log(`v060_animation_check: ${pass} passed, ${fails.length} failed`);
if (fails.length) {
  fails.forEach((f) => console.log('FAIL ' + f));
  process.exit(1);
}
console.log('PASS ' + pass);
console.log('全部通过');
if (process.versions && process.versions.electron) {
  try { require('electron').app.quit(); } catch (_) { /* 已在纯 node 环境 */ }
}
