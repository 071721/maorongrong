#!/usr/bin/env node
'use strict';
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.6.0 Batch 4 回归：行为格式 + 行为状态机 + 主进程读盘。
   A. behavior-schema 归一化（严格错 / 宽容修）
   B. BehaviorEngine（事件转移 / 精确 from 优先 / 冷却 / 超时 / one-shot 回退 / 销毁）
   C. PetPackageManager.readBehaviorTree（越界 / 超限 / 坏 JSON）
   全部纯 node，不需要 DOM。
   用法：node tools/v060_behavior_check.js */

const fs = require('fs');
const os = require('os');
const path = require('path');

const S = require('../src/shared/behavior-schema.js');
const E = require('../src/renderer/adapters/declarative/behavior-engine.js');
const EV = require('../src/shared/event-types.js');

let pass = 0;
const fails = [];
function ok(cond, msg) { if (cond) pass += 1; else fails.push(msg); }
function hasWarn(r, needle) {
  return r.ok && (r.warnings || []).some((w) => String(w).indexOf(needle) >= 0);
}
const EVENT_TYPES = Object.keys(EV.TYPE).map((k) => EV.TYPE[k]);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mr-v060-behavior-'));

// ---------- A. 格式 ----------
function base() {
  return {
    version: 1,
    initial: 'idle',
    states: {
      idle: { animation: 'idle', timeout: { afterMs: [3000, 9000], to: 'idle' } },
      typing: { animation: 'typing', timeout: { afterMs: 2000, to: 'idle' } },
      happy: { animation: 'happy', once: true, next: 'idle' }
    },
    transitions: [
      { from: '*', on: 'keyboard.activity', match: { state: 'down' }, to: 'typing' },
      { from: 'typing', on: 'pet.clicked', to: 'happy', cooldownMs: 800 }
    ]
  };
}

const r1 = S.normalize(base(), { animations: ['idle', 'typing', 'happy'] });
ok(r1.ok, '合法行为文件应通过');
ok(r1.ok && r1.initial === 'idle', 'initial 应保留');
ok(r1.ok && Object.keys(r1.states).length === 3, '状态数应保留');
ok(r1.ok && r1.states.idle.timeout.min === 3000 && r1.states.idle.timeout.max === 9000, '超时区间应保留');
ok(r1.ok && r1.transitions.length === 2, '转移数应保留');
ok(r1.ok && r1.transitions[0].match.state === 'down', 'match 条件应保留');

ok(!S.normalize(Object.assign(base(), { version: 2 })).ok, 'version 2 应被拒');
ok(String(S.normalize({ version: 1 }).error).indexOf('状态') >= 0, '缺 states 应被拒');
const manyStates = {};
for (let i = 0; i < 33; i += 1) manyStates['s' + i] = { animation: 'idle' };
ok(String(S.normalize({ version: 1, states: manyStates }).error).indexOf('上限') >= 0, '超过 32 个状态应被拒');

const noAnim = base();
delete noAnim.states.idle.animation;
ok(!S.normalize(noAnim).ok, '状态缺 animation 应被拒');

const ghost = base();
ghost.states.idle.animation = 'ghost';
ok(hasWarn(S.normalize(ghost, { animations: ['idle'] }), 'ghost'), '引用不存在的动画应给 warning');

const fixed = base();
fixed.states.typing.timeout = { afterMs: 1500, to: 'idle' };
const rFixed = S.normalize(fixed);
ok(rFixed.ok && rFixed.states.typing.timeout.min === 1500 && rFixed.states.typing.timeout.max === 1500, '数字超时应视为固定值');

const swap = base();
swap.states.typing.timeout = { afterMs: [9000, 2000], to: 'idle' };
const rSwap = S.normalize(swap);
ok(rSwap.ok && rSwap.states.typing.timeout.min === 2000, '超时区间颠倒应交换');
ok(hasWarn(rSwap, '颠倒'), '超时区间颠倒应给 warning');

const tooSmall = base();
tooSmall.states.typing.timeout = { afterMs: 50, to: 'idle' };
ok(!S.normalize(tooSmall).ok, '超时小于 100ms 应被拒');

const badTo = base();
badTo.states.typing.timeout = { afterMs: 1000, to: 'nope' };
ok(!S.normalize(badTo).ok, 'timeout.to 指向不存在状态应被拒');

const badTransTo = base();
badTransTo.transitions[0].to = 'nope';
ok(!S.normalize(badTransTo).ok, '转移 to 指向不存在状态应被拒');

const badFrom = base();
badFrom.transitions.push({ from: 'nope', on: 'pet.clicked', to: 'idle' });
const rFrom = S.normalize(badFrom);
ok(rFrom.ok && rFrom.transitions.length === 2, 'from 指向不存在状态的转移应被丢弃');
ok(hasWarn(rFrom, 'from'), '丢弃转移应给 warning');

const unknownEvent = base();
unknownEvent.transitions[0].on = 'keyboard.explode';
const rEvt = S.normalize(unknownEvent, { eventTypes: EVENT_TYPES });
ok(rEvt.ok, '未知事件类型不应拦安装');
ok(hasWarn(rEvt, 'keyboard.explode'), '未知事件类型应给 warning');

const badMatch = base();
badMatch.transitions[0].match = 'state=down';
const rMatch = S.normalize(badMatch);
ok(rMatch.ok && Object.keys(rMatch.transitions[0].match).length === 0, 'match 不是对象应忽略');
ok(hasWarn(rMatch, 'match'), 'match 不是对象应给 warning');

const objMatch = base();
objMatch.transitions[0].match = { state: 'down', deep: { a: 1 } };
const rObj = S.normalize(objMatch);
ok(rObj.ok && rObj.transitions[0].match.deep === undefined, 'match 里的对象值应被忽略');
ok(hasWarn(rObj, 'deep'), 'match 对象值应给 warning');

const wideMatch = base();
wideMatch.transitions[0].match = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, g: 7, h: 8, i: 9 };
ok(S.normalize(wideMatch).transitions[0].match.i === undefined, 'match 超过 8 个条件应截断');

const cd = base();
cd.transitions[0].cooldownMs = 999999;
const rCd = S.normalize(cd);
ok(rCd.ok && rCd.transitions[0].cooldownMs === 60000, 'cooldown 超上限应夹到 60000');

const badInitial = base();
badInitial.initial = 'nope';
ok(!S.normalize(badInitial).ok, 'initial 指向不存在状态应被拒');

const noInitial = base();
delete noInitial.initial;
ok(S.normalize(noInitial).initial === 'idle', '缺 initial 应用第一个状态');

const manyTrans = base();
for (let i = 0; i < 65; i += 1) manyTrans.transitions.push({ on: 'pet.clicked', to: 'idle' });
ok(String(S.normalize(manyTrans).error).indexOf('上限') >= 0, '超过 64 条转移应被拒');

const badNext = base();
badNext.states.happy.next = 'nope';
ok(!S.normalize(badNext).ok, 'once 的 next 指向不存在状态应被拒');

const nextNoOnce = base();
nextNoOnce.states.typing.next = 'idle';
ok(hasWarn(S.normalize(nextNoOnce), 'next'), '非 once 状态写 next 应给 warning');

ok(!S.normalize('{ 坏').ok, '坏 JSON 应被拒');
ok(S.normalize(JSON.stringify(base())).ok, '字符串输入应可用');

const weirdName = base();
weirdName.states.Idle2 = { animation: 'idle' };
ok(S.normalize(weirdName).ok, '不规范状态名只警告不拦');
ok(hasWarn(S.normalize(weirdName), '命名规范'), '不规范状态名应给 warning');

// ---------- B. 引擎 ----------
// 行为引擎单帧 dt 同样有 200ms 上限，测试要走多帧推进
function advance(eng, ms, step) {
  const s = step || 50;
  let left = ms;
  while (left > 0) { const d = Math.min(s, left); eng.update(d); left -= d; }
}

function makeAnim() {  const calls = [];
  let playing = [];
  return {
    calls,
    play(name, opts) {
      calls.push(['play', name, opts && opts.loop]);
      playing = [name];
      return true;
    },
    stop() { calls.push(['stop']); playing = []; return true; },
    getState() { return { playing: playing.slice() }; },
    finish() { playing = []; }
  };
}

{
  const anim = makeAnim();
  const eng = new E.BehaviorEngine(anim, { rng: () => 0 });
  const r = eng.load(base(), { animations: ['idle', 'typing', 'happy'], eventTypes: EVENT_TYPES });
  ok(r.ok && r.initial === 'idle', '引擎 load 应返回初始状态');
  ok(eng.getState().state === null, 'load 后未 start 时不应有状态');
  ok(eng.start() === true, 'start 应成功');
  ok(eng.getState().state === 'idle', 'start 应进入 initial');
  ok(anim.calls.some((c) => c[0] === 'play' && c[1] === 'idle'), '进入 idle 应播 idle 动画');
  ok(eng.getState().timeoutMs === 3000, 'rng=0 时超时应取区间下限');
  ok(eng.start('typing') === true && eng.getState().state === 'typing', 'start 可指定状态');
  ok(eng.start('nope') === true, 'start 传非法状态应回落到 initial');
  eng.destroy();
}

{
  const anim = makeAnim();
  const seen = [];
  const eng = new E.BehaviorEngine(anim, { rng: () => 0.5, onStateChange: (n, p) => seen.push([n, p]) });
  eng.load(base());
  eng.start();
  ok(eng.handleEvent({ type: 'keyboard.activity', payload: { state: 'down' } }) === true, '按下键应触发转移到 typing');
  ok(eng.getState().state === 'typing', '应进入 typing');
  ok(seen.length >= 2 && seen[seen.length - 1][0] === 'typing' && seen[seen.length - 1][1] === 'idle', '状态回调应带新状态和旧状态');
  ok(eng.handleEvent({ type: 'keyboard.activity', payload: { state: 'up' } }) === false, 'match 不满足不应转移');
  ok(eng.getState().state === 'typing', '应仍在 typing');
  ok(eng.handleEvent({ type: 'pet.clicked', payload: {} }) === true, 'typing 下点击应转 happy');
  ok(eng.getState().pendingNext === 'idle', 'one-shot 状态应记住 next');
  anim.finish();
  eng.update(16);
  ok(eng.getState().state === 'idle', 'one-shot 播完应自动回 next');
  ok(eng.handleEvent({ type: 'nope' }) === false, '未知事件不应转移');
  advance(eng, 1000);
  ok(eng.getState().elapsed >= 1000, 'elapsed 应累计');
  ok(eng.destroy() === true, 'destroy 应成功');
  ok(eng.destroy() === true, '重复 destroy 应幂等');
  ok(eng.handleEvent({ type: 'pet.clicked', payload: {} }) === false, 'destroy 后事件应被忽略');
  ok((() => { try { eng.update(16); return true; } catch (_) { return false; } })(), 'destroy 后 update 不应抛错');
}

{
  // 精确 from 优先于 *（即使 * 写在前面）
  const anim = makeAnim();
  const eng = new E.BehaviorEngine(anim, { rng: () => 0 });
  eng.load({
    version: 1, initial: 'idle',
    states: { idle: { animation: 'idle' }, typing: { animation: 'typing' }, happy: { animation: 'happy' } },
    transitions: [
      { from: '*', on: 'pet.clicked', to: 'happy' },
      { from: 'idle', on: 'pet.clicked', to: 'typing' }
    ]
  });
  eng.start();
  eng.handleEvent({ type: 'pet.clicked', payload: {} });
  ok(eng.getState().state === 'typing', '精确 from 应压过 *');
  eng.destroy();
}

{
  // 冷却
  const anim = makeAnim();
  const eng = new E.BehaviorEngine(anim, { rng: () => 0 });
  eng.load({
    version: 1, initial: 'idle',
    states: { idle: { animation: 'idle' }, happy: { animation: 'happy' } },
    transitions: [{ from: '*', on: 'pet.clicked', to: 'happy', cooldownMs: 800 }]
  });
  eng.start();
  ok(eng.handleEvent({ type: 'pet.clicked', payload: {} }) === true, '第一次点击应触发');
  ok(eng.handleEvent({ type: 'pet.clicked', payload: {} }) === false, '冷却内第二次点击应被拒');
  advance(eng, 500);
  ok(eng.handleEvent({ type: 'pet.clicked', payload: {} }) === false, '冷却内（500ms）仍应被拒');
  advance(eng, 400);
  ok(eng.handleEvent({ type: 'pet.clicked', payload: {} }) === true, '冷却结束（900ms）后应可再触发');
  eng.destroy();
}

{
  // 超时自动转移（固定值）
  const anim = makeAnim();
  const eng = new E.BehaviorEngine(anim, { rng: () => 0 });
  eng.load({
    version: 1, initial: 'idle',
    states: {
      idle: { animation: 'idle', timeout: { afterMs: 1000, to: 'typing' } },
      typing: { animation: 'typing' }
    },
    transitions: []
  });
  eng.start();
  advance(eng, 999);
  ok(eng.getState().state === 'idle', '未到超时不应转移');
  advance(eng, 2);
  ok(eng.getState().state === 'typing', '到超时应转走');
  eng.destroy();
}

{
  // 动画不存在（play 返回 false）时 one-shot 不能原地打转
  const anim = { play: () => false, stop: () => true, getState: () => ({ playing: [] }) };
  const eng = new E.BehaviorEngine(anim, { rng: () => 0 });
  eng.load({
    version: 1, initial: 'happy',
    states: { happy: { animation: 'ghost', once: true, next: 'idle' }, idle: { animation: 'idle' } },
    transitions: []
  });
  eng.start();
  ok(eng.getState().state === 'happy', '动画播不了时应停在原状态');
  eng.update(100);
  ok(eng.getState().state === 'happy', '动画播不了时不应无限跳 next');
  ok(eng.warnings.some((w) => w.indexOf('ghost') >= 0), '播不了的动画应给 warning');
  eng.destroy();
}

{
  // 进入状态先停掉上一个动画
  const anim = makeAnim();
  const eng = new E.BehaviorEngine(anim, { rng: () => 0 });
  eng.load(base());
  eng.start();
  anim.calls.length = 0;
  eng.handleEvent({ type: 'keyboard.activity', payload: { state: 'down' } });
  ok(anim.calls[0][0] === 'stop', '切换状态前应先 stop');
  ok(anim.calls[1][0] === 'play' && anim.calls[1][1] === 'typing', '随后应播新动画');
  eng.destroy();
}

// ---------- C. 主进程 readBehaviorTree ----------
{
  const { PetPackageManager } = require('../src/main/pet-package-manager');
  const userData = path.join(tmp, 'userData');
  const petDir = path.join(userData, 'pets', 'community.fox.behavior');
  fs.mkdirSync(petDir, { recursive: true });
  fs.writeFileSync(path.join(petDir, 'appearance.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><g data-part="body"><path d="M0 0"/></g></svg>', 'utf8');
  fs.writeFileSync(path.join(petDir, 'animations.json'),
    JSON.stringify({ version: 1, animations: { idle: { durationMs: 1000, tracks: [{ part: 'body', keyframes: [{ at: 0, rotate: 0 }, { at: 1, rotate: 1 }] }] } } }), 'utf8');
  const behaviorDoc = base();
  fs.writeFileSync(path.join(petDir, 'behaviors.json'), JSON.stringify(behaviorDoc), 'utf8');
  fs.writeFileSync(path.join(petDir, 'manifest.json'), JSON.stringify({
    manifestVersion: 1, schemaVersion: 3, id: 'community.fox.behavior',
    name: { 'zh-CN': '赤狐' }, version: '1.0.0', species: 'fox', author: 'Community',
    runtime: { adapter: 'declarative-svg', minVersion: '0.6.0' },
    appearance: { type: 'svg', entry: 'appearance.svg', viewBox: '0 0 400 400' },
    animations: { idle: { type: 'declarative', entry: 'animations.json' } },
    behaviors: { entry: 'behaviors.json' },
    capabilities: []
  }), 'utf8');

  const pm = new PetPackageManager(userData);
  pm.scan();
  const rec = pm.get('community.fox.behavior');
  ok(!!rec, '主进程应扫到声明式宠物包');

  const r = pm.readBehaviorTree('community.fox.behavior');
  ok(r && r.ok === true, 'readBehaviorTree 应返回行为定义（实际：' + (r && r.error) + '）');
  ok(r && r.doc && r.doc.states && !!r.doc.states.idle, 'readBehaviorTree 应带回 states');
  ok(r && r.bytes > 0 && r.entry === 'behaviors.json', 'readBehaviorTree 应带回 entry 和字节数');
  ok(pm.readBehaviorTree('official.cat.default') === null, '内置宠物不应返回行为树');

  if (rec) {
    const saved = rec.manifest.behaviors.entry;
    rec.manifest.behaviors.entry = '../evil.json';
    const rEsc = pm.readBehaviorTree('community.fox.behavior');
    ok(rEsc && rEsc.ok === false && String(rEsc.error).indexOf('越界') >= 0, '行为路径越界应被拒');
    rec.manifest.behaviors.entry = saved;
  }

  fs.writeFileSync(path.join(petDir, 'behaviors.json'), ' '.repeat(70 * 1024), 'utf8');
  const rBig = pm.readBehaviorTree('community.fox.behavior');
  ok(rBig && rBig.ok === false && String(rBig.error).indexOf('上限') >= 0, '行为文件超大应被拒');

  fs.writeFileSync(path.join(petDir, 'behaviors.json'), '{"version":1}', 'utf8');
  const rNoStates = pm.readBehaviorTree('community.fox.behavior');
  ok(rNoStates && rNoStates.ok === false && String(rNoStates.error).indexOf('states') >= 0, '缺 states 应报错');

  fs.writeFileSync(path.join(petDir, 'behaviors.json'), '{ 坏', 'utf8');
  const rBad = pm.readBehaviorTree('community.fox.behavior');
  ok(rBad && rBad.ok === false && String(rBad.error).indexOf('读取失败') >= 0, '坏 JSON 应报读取失败');
}

// ---------- 结果 ----------
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* 清不掉不影响结论 */ }

console.log(`v060_behavior_check: ${pass} passed, ${fails.length} failed`);
if (fails.length) {
  fails.forEach((f) => console.log('FAIL ' + f));
  process.exit(1);
}
console.log('PASS ' + pass);
console.log('全部通过');
if (process.versions && process.versions.electron) {
  try { require('electron').app.quit(); } catch (_) { /* 已在纯 node 环境 */ }
}
