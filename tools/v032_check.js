// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.3.2 稳定性修复回归（离屏）。
   覆盖：单一回滚责任（只恢复一次/最终结果回报/回滚失败如实报错）、
   装载串行化（快速切换无重复挂载）、PET_LOAD_RESULT 发送者校验、
   设置窗口焦点、按键名剥离、能力门控、暂停恢复。
   原 tools/v03_check.js 与 tools/v031_check.js 保持原样不动。
   用法: electron tools/v032_check.js */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { TYPE } = require('../src/shared/event-types');

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 220) : ''}`);
};

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  // ================= 主进程侧单元测试 =================

  // ---- 设置窗口输入不触发宠物动画（InputManager 焦点门控） ----
  {
    const { InputManager } = require('../src/main/input-manager');
    const got = [];
    const bus = { emit: (t, p) => got.push({ t, p }) };
    const im = new InputManager({ eventBus: bus, win: null, settingsWin: null, getSettings: () => ({}), bumpTypeCount: () => {} });
    im.startKeyListener();            // 只注册处理函数，不 start 全局钩子
    const h = im.handlers;
    im.setWindows({ settingsWin: { isDestroyed: () => false, isFocused: () => true } });
    h.down({ keycode: 30 }); h.wheel({});   // 'a'
    check('焦点: 设置窗口有焦点时键盘/滚轮事件被忽略', got.length === 0, `got=${got.length}`);
    im.setWindows({ settingsWin: null });
    h.down({ keycode: 30 });
    check('焦点: 失去焦点后键盘事件恢复', got.length === 1, `got=${got.length}`);

    // ---- T9a: 鼠标左右/中键事件（libuiohook 键码 1=左 2=右 4=中） ----
    // v0.6（P1-2）：up 只对「真的按下过」的按钮放行。原来这里 right down 配了个 middle up
    // （野 up 也能上报），正好是新行为要堵的洞 —— 改成正常配对，并额外验证野 up 被丢弃。
    h.mousedown({ button: 1 }); h.mouseup({ button: 1 });
    h.mousedown({ button: 2 }); h.mouseup({ button: 2 });
    h.mousedown({ button: 4 }); h.mouseup({ button: 4 });
    const beforeWild = got.length;
    h.mouseup({ button: 8 });                 // 从没按下过的按钮
    check('T9a: 鼠标左/右/中键 down/up 正确上报（mouse.button）',
      got.length === 7 && got[1].t === TYPE.MOUSE_BUTTON
      && got[1].p.button === 'left' && got[1].p.state === 'down'
      && got[2].p.button === 'left' && got[2].p.state === 'up'
      && got[3].p.button === 'right' && got[3].p.state === 'down'
      && got[4].p.button === 'right' && got[4].p.state === 'up'
      && got[5].p.button === 'middle' && got[5].p.state === 'down'
      && got[6].p.button === 'middle' && got[6].p.state === 'up', JSON.stringify(got.slice(1)));
    check('T9a-2: 没按下过的鼠标按钮 up 不上报', got.length === beforeWild, `got=${got.length}`);

    // ---- T9b: 隐私/设置窗口焦点下鼠标按键事件截断 ----
    const settings2 = { privacy: false };
    const got2 = [];
    const im2 = new InputManager({ eventBus: { emit: (t, p) => got2.push({ t, p }) }, win: null,
      settingsWin: null, getSettings: () => settings2, bumpTypeCount: () => {} });
    im2.startKeyListener();
    const h2 = im2.handlers;
    settings2.privacy = true;
    h2.mousedown({ button: 1 }); h2.mouseup({ button: 1 }); h2.wheel({});
    check('T9b: 隐私模式下鼠标按键事件源头截断', got2.length === 0, `got2=${got2.length}`);
    settings2.privacy = false;
    im2.setWindows({ settingsWin: { isDestroyed: () => false, isFocused: () => true } });
    h2.mousedown({ button: 1 }); h2.mouseup({ button: 1 });
    check('T9b: 设置窗口有焦点时鼠标按键事件截断', got2.length === 0, `got2=${got2.length}`);
    im2.setWindows({ settingsWin: null });
    h2.mousedown({ button: 2 }); h2.mouseup({ button: 2 });
    check('T9b: 恢复后鼠标按键事件恢复上报',
      got2.length === 2 && got2[0].t === TYPE.MOUSE_BUTTON && got2[0].p.button === 'right'
      && got2[1].p.state === 'up', JSON.stringify(got2));
    im2.stop();
    im.stop();
  }

  // ---- PET_LOAD_RESULT 协议处理（复制 main.js registerIpc 的 guard+handler 语义） ----
  // 另有静态断言（见文末）钉住 main.js 真实代码确实用 guard 包裹该通道。
  {
    const { PetPackageManager } = require('../src/main/pet-package-manager');
    const pm = new PetPackageManager(path.join(os.tmpdir(), 'mrr-v032-test-' + Date.now()));
    pm.installed = { schemaVersion: 1, activePetId: null, installed: [] };
    pm.pets.set('official.cat.default', { manifest: { id: 'official.cat.default', version: '1' }, dir: 'x' });
    pm.pets.set('official.corgi.default', { manifest: { id: 'official.corgi.default', version: '1' }, dir: 'y' });
    pm.activeId = 'official.cat.default';
    pm.installed.activePetId = 'official.cat.default';
    pm.saveInstalled();

    // 复刻 main.js 的 guard + PET_LOAD_RESULT 处理器（与 main.js 逻辑一致）
    const sent = [];                       // 捕获向渲染层重发的 PET_LOAD
    const fakeWin = { isDestroyed: () => false, webContents: { send: (ch, data) => sent.push({ ch, data }) } };
    const LEGIT = { name: 'legit-sender' };
    const pendingRef = { cur: null };      // pendingPetSwitch
    const resentRef = { last: null };      // petLoadFailRetried
    const senderOk = (e) => !!(e && e.sender === LEGIT);
    const handler = (res, sender) => {
      const event = { sender: sender || LEGIT };
      if (!senderOk(event)) return false;  // guard
      if (!pm) return true;
      const ok = !!(res && res.ok);
      const id = res && typeof res.id === 'string' ? res.id : null;
      const pending = pendingRef.cur;
      if (pending && ok && id === pending.newId) {
        pendingRef.cur = null; pm.saveInstalled(); return true;
      }
      if (pending && !ok && id === pending.newId) {
        const restoredId = res && typeof res.activeId === 'string' ? res.activeId : null;
        pm.revertActive(restoredId || pending.prevId);
        pendingRef.cur = null;
        if (res && !res.rolledBack && !pending.resent && !fakeWin.isDestroyed()) {
          pending.resent = true;
          const prev = pm.getActive();
          if (prev && prev.manifest.id !== id) fakeWin.webContents.send('pet:load', { manifest: prev.manifest });
        }
        return true;
      }
      if (pending) return true;            // 陈旧报告忽略
      if (ok) return true;
      if (id && pm.activeId === id && resentRef.last !== id) {
        resentRef.last = id;
        const fb = pm.revertActive(null);
        if (fb && fb.manifest.id !== id) fakeWin.webContents.send('pet:load', { manifest: fb.manifest });
      }
      return true;
    };
    const fileActive = () => JSON.parse(fs.readFileSync(pm.installedFile, 'utf8')).activePetId;
    const beginSwitch = (newId) => {
      const prevId = pm.activeId;
      pm.setActive(newId, { persist: false });
      pendingRef.cur = { prevId, newId, resent: false };
    };

    // 1) 正常确认
    beginSwitch('official.corgi.default');
    handler({ ok: true, id: 'official.corgi.default' });
    check('协议: 成功回报持久化 activePetId', pm.activeId === 'official.corgi.default' && fileActive() === 'official.corgi.default' && pendingRef.cur === null);

    // 2) 最终失败 rolledBack:true → 以 activeId 回滚落盘，且不重发（防重复 mount）
    beginSwitch('official.cat.default');
    sent.length = 0;
    handler({ ok: false, id: 'official.cat.default', error: 'boom', rolledBack: true, activeId: 'official.corgi.default' });
    check('协议: 最终失败以渲染层 activeId 回滚落盘（界面=记录一致）',
      pm.activeId === 'official.corgi.default' && fileActive() === 'official.corgi.default' && pendingRef.cur === null);
    check('协议: 渲染层已回滚时主进程不重发旧宠物', sent.length === 0, JSON.stringify(sent));

    // 3) rolledBack:false（渲染层恢复失败）→ 重发旧宠物兜底，且只发一次
    beginSwitch('official.corgi.default');
    sent.length = 0;
    handler({ ok: false, id: 'official.corgi.default', error: 'boom', rolledBack: false, activeId: null });
    handler({ ok: false, id: 'official.corgi.default', error: 'boom', rolledBack: false, activeId: null }); // 重复报告
    check('协议: 渲染层恢复不了才重发旧宠物且只发一次',
      sent.length === 1 && sent[0].data.manifest.id === 'official.cat.default'
      && pm.activeId === 'official.cat.default', JSON.stringify(sent));
    handler({ ok: true, id: 'official.cat.default' });  // 兜底装载成功确认

    // 4) 陈旧报告（快速切换时旧结果）被忽略
    beginSwitch('official.corgi.default');
    handler({ ok: false, id: 'official.cat.default', rolledBack: true, activeId: 'official.corgi.default' }); // 非目标本人
    check('协议: 切换中陈旧失败报告被忽略', pendingRef.cur !== null && pm.activeId === 'official.corgi.default');
    handler({ ok: true, id: 'official.corgi.default' });
    check('协议: 后续正常确认仍生效', pm.activeId === 'official.corgi.default' && pendingRef.cur === null);

    // 5) 启动首装失败（无 pending）→ 备胎重发一次
    pm.revertActive('official.cat.default');   // activeId=cat
    resentRef.last = null; sent.length = 0;
    handler({ ok: false, id: 'official.cat.default', rolledBack: false, activeId: null });
    check('协议: 启动首装失败换备胎重发一次',
      sent.length === 1 && sent[0].data.manifest.id === 'official.corgi.default'
      && pm.activeId === 'official.corgi.default', JSON.stringify(sent) + ` active=${pm.activeId}`);

    // 6) 非法发送者不能伪造回报
    beginSwitch('official.cat.default');
    const before = { active: pm.activeId, file: fileActive(), sentLen: sent.length };
    const forged = handler({ ok: true, id: 'official.cat.default' }, { name: 'attacker' });
    check('协议: 非法发送者伪造 PET_LOAD_RESULT 被拒绝（状态零变化）',
      forged === false && pm.activeId === before.active && fileActive() === before.file && pendingRef.cur !== null
      && sent.length === before.sentLen, `active=${pm.activeId} pending=${!!pendingRef.cur}`);
    pendingRef.cur = null; pm.revertActive('official.corgi.default');
  }

  // ================= 渲染端离屏测试 =================
  const win = new BrowserWindow({
    x: -2200, y: 0, width: 380, height: 500, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  win.webContents.on('console-message', (...args) => {
    const msg = args.find((a) => typeof a === 'string' && a.length > 0 && !/^file:|^http/.test(a));
    if (msg && /error|失败|残留/i.test(msg)) console.log('[renderer]', msg);
  });
  await new Promise((r) => setTimeout(r, 1400));

  const evalJs = (code) => win.webContents.executeJavaScript(code)
    .catch((e) => { console.log('SCRIPT-ERROR:', String(e && e.message || e).slice(0, 300)); return null; });
  const emitKey = (name, state) => evalJs(
    `window.__test.emitEvent(JSON.stringify({type:'keyboard.activity',timestamp:Date.now(),source:'platform',payload:{name:${JSON.stringify(name)},state:'${state}',hand:'left',keyCategory:'letter'}}))`
  );
  const getReports = () => evalJs('window.__test.loadResultsJson()').then((s) => JSON.parse(s || '[]'));
  const clearReports = () => evalJs('window.__test.clearLoadResults()');

  const mkManifest = (id, adapter, caps) => ({ manifestVersion: 1, id,
    name: { 'zh-CN': id }, version: '1.0.0', author: 't',
    runtime: { adapter, minVersion: '0.3.0' }, appearance: { type: 'svg' },
    animations: { idle: { type: 'native' } },
    capabilities: caps || ['keyboard.activity', 'mouse.position', 'mouse.interaction'] });
  const CAT = () => mkManifest('official.cat.default', 'cat');
  const CORGI = () => mkManifest('official.corgi.default', 'corgi');

  // ---- 基线 ----
  const s0 = await evalJs(`(() => { const h = window.__mrrHost;
    return { state: h.runtime.state, adapter: h.runtime.adapter && h.runtime.adapter.id,
      chainBusy: typeof h._mountChain !== 'undefined' }; })()`);
  check('基线: 官方猫运行中，装载串行化已就位', s0.state === 'running' && s0.adapter === 'cat' && s0.chainBusy === true, JSON.stringify(s0));
  await clearReports();

  // ---- T1 新宠物正常加载，旧宠物正常卸载 ----
  const t1 = await evalJs(`(async () => {
    const h = window.__mrrHost;
    const ok = await h.mount(${JSON.stringify(JSON.stringify(CORGI()))} ? JSON.parse(${JSON.stringify(JSON.stringify(CORGI()))}) : null);
    return { ok, state: h.runtime.state, adapter: h.runtime.adapter && h.runtime.adapter.id,
      catGone: !window.__catPose, catHidden: document.getElementById('pet-cat').style.display === 'none',
      corgiShown: document.getElementById('pet-corgi').style.display !== 'none' };
  })()`);
  let reports = await getReports();
  check('T1: 新宠物正常加载旧宠物正常卸载（一次性 ok 报告）',
    t1 && t1.ok && t1.state === 'running' && t1.adapter === 'corgi' && t1.catGone && t1.catHidden && t1.corgiShown
    && reports.length === 1 && reports[0].ok && reports[0].id === 'official.corgi.default',
    JSON.stringify(t1) + ' reports=' + JSON.stringify(reports));
  await clearReports();

  // ---- T2 初始化失败：旧宠物只恢复一次，最终失败报告只有一条 ----
  const t2 = await evalJs(`(async () => {
    const h = window.__mrrHost;
    // 给真实柯基适配器套计数壳
    const Orig = window.MRRAdapters.corgi;
    window.__t2counts = { corgiInit: 0, corgiDestroy: 0 };
    window.MRRAdapters.corgi = class extends Orig {
      async initialize(...a) { window.__t2counts.corgiInit++; return super.initialize(...a); }
      async destroy(...a) { window.__t2counts.corgiDestroy++; return super.destroy(...a); }
    };
    window.__t2OrigCorgi = Orig;
    window.MRRAdapters.broken2 = class {
      static containerId = 'pet-nonexist';
      constructor() { this.id = 'broken2'; this.containerId = 'pet-nonexist'; }
      async initialize() { throw new Error('boom2'); }
    };
    const ok = await h.mount(JSON.parse(${JSON.stringify(JSON.stringify(mkManifest('official.broken2.test', 'broken2')))}));
    return { ok, state: h.runtime.state, adapter: h.runtime.adapter && h.runtime.adapter.id,
      counts: window.__t2counts, err: document.getElementById('err').textContent };
  })()`);
  reports = await getReports();
  check('T2: 初始化失败旧宠物只恢复一次（回滚 init 恰好 1 次）',
    t2 && t2.ok === false && t2.state === 'running' && t2.adapter === 'corgi'
    && t2.counts.corgiInit === 1, JSON.stringify(t2));
  check('T2: 只有一条最终失败报告（rolledBack:true + activeId 指向恢复的宠物）',
    reports.length === 1 && reports[0].ok === false && reports[0].id === 'official.broken2.test'
    && reports[0].rolledBack === true && reports[0].activeId === 'official.corgi.default',
    JSON.stringify(reports));
  check('T2: 回滚成功有明确错误提示（不含假装成功文案）',
    /装载失败/.test(t2.err || '') && /已恢复上一只宠物/.test(t2.err || ''), t2.err);
  await clearReports();

  // ---- T3 回滚失败：明确报错，不假装恢复成功 ----
  const t3 = await evalJs(`(async () => {
    const h = window.__mrrHost;
    // 把当前柯基适配器也换成坏的 → 切到 broken3 失败后，回滚同样失败
    window.MRRAdapters.corgi = class {
      constructor() { this.id = 'corgi'; this.containerId = 'pet-corgi'; }
      async initialize() { throw new Error('corgi-broken'); }
    };
    window.MRRAdapters.broken3 = class {
      constructor() { this.id = 'broken3'; this.containerId = 'pet-nonexist'; }
      async initialize() { throw new Error('boom3'); }
    };
    const ok = await h.mount(JSON.parse(${JSON.stringify(JSON.stringify(mkManifest('official.broken3.test', 'broken3')))}));
    const r = { ok, state: h.runtime.state, adapter: h.runtime.adapter && h.runtime.adapter.id,
      err: document.getElementById('err').textContent };
    // 还原真实柯基并恢复运行（验证测试环境可自愈）
    window.MRRAdapters.corgi = window.__t2OrigCorgi;
    const ok2 = await h.mount(JSON.parse(${JSON.stringify(JSON.stringify(CORGI()))}));
    r.recovered = ok2 && h.runtime.state === 'running' && h.runtime.adapter && h.runtime.adapter.id === 'corgi';
    return r;
  })()`);
  reports = await getReports();
  check('T3: 回滚也失败时明确报错不假装成功',
    t3 && t3.ok === false && /自动恢复失败/.test(t3.err || ''), JSON.stringify(t3));
  const t3rep = reports.filter((x) => x.id === 'official.broken3.test');
  check('T3: 回滚失败报告 rolledBack:false + activeId:null',
    t3rep.length === 1 && t3rep[0].rolledBack === false && t3rep[0].activeId === null, JSON.stringify(t3rep));
  check('T3: 还原适配器后可恢复运行', t3 && t3.recovered === true);
  await clearReports();

  // ---- T4 连续快速切换：并发 mount 串行执行，无重复挂载/状态错乱 ----
  const t4 = await evalJs(`(async () => {
    const h = window.__mrrHost;
    const cnt = { catInit: 0, corgiInit: 0 };
    const wrap = (key) => {
      const O = window.MRRAdapters[key];
      window.MRRAdapters[key] = class extends O {
        async initialize(...a) { cnt[key + 'Init']++; return super.initialize(...a); }
      };
    };
    wrap('cat'); wrap('corgi');
    // 三连发不等待：猫 → 柯基 → 猫
    const p1 = h.mount(JSON.parse(${JSON.stringify(JSON.stringify(CAT()))}));
    const p2 = h.mount(JSON.parse(${JSON.stringify(JSON.stringify(CORGI()))}));
    const p3 = h.mount(JSON.parse(${JSON.stringify(JSON.stringify(CAT()))}));
    const r = await Promise.all([p1, p2, p3]);
    return { results: r, cnt,
      state: h.runtime.state, adapter: h.runtime.adapter && h.runtime.adapter.id,
      manifestId: h.manifest && h.manifest.id,
      catShown: document.getElementById('pet-cat').style.display !== 'none',
      corgiHidden: document.getElementById('pet-corgi').style.display === 'none' };
  })()`);
  reports = await getReports();
  check('T4: 快速三连切换串行完成，最终状态=最后一只',
    t4 && t4.results.join() === 'true,true,true' && t4.state === 'running' && t4.adapter === 'cat'
    && t4.manifestId === 'official.cat.default' && t4.catShown && t4.corgiHidden, JSON.stringify(t4));
  check('T4: 每次切换恰好初始化一次目标适配器（无重复 mount/destroy 竞争）',
    t4.cnt.catInit === 2 && t4.cnt.corgiInit === 1, JSON.stringify(t4.cnt));
  check('T4: 三次切换各回报一次成功，无失败报告',
    reports.length === 3 && reports.every((x) => x.ok), JSON.stringify(reports.map((x) => x.id)));
  await clearReports();

  // ---- T5 非官方宠物收不到具体按键名 ----
  const t5 = await evalJs(`(async () => {
    window.MRRAdapters.recorder = class {
      constructor() { this.id = 'recorder'; this.containerId = 'pet-cat'; this.events = []; }
      async initialize() {}
      handleEvent(e) { this.events.push(e); }
    };
    const h = window.__mrrHost;
    await h.mount(JSON.parse(${JSON.stringify(JSON.stringify(mkManifest('thirdparty.rec', 'recorder')))}));
    return { mounted: h.manifest.id };
  })()`);
  await new Promise((r) => setTimeout(r, 300));
  await emitKey('a', 'down');
  await new Promise((r) => setTimeout(r, 400));
  const t5b = await evalJs(`(() => {
    const evs = window.__mrrHost.runtime.adapter.events;
    return { n: evs.length, payload: evs.length ? evs[0].payload : null }; })()`);
  check('T5: 非官方宠物收到通用事件但无具体按键名',
    t5 && t5.mounted === 'thirdparty.rec' && t5b.n === 1 && t5b.payload
    && t5b.payload.name === undefined && t5b.payload.keyCategory === 'letter', JSON.stringify(t5b));
  await emitKey('a', 'up');

  // ---- T6 未申请 capabilities 收不到对应事件 ----
  await evalJs(`(async () => {
    const h = window.__mrrHost;
    await h.mount(JSON.parse(${JSON.stringify(JSON.stringify(mkManifest('thirdparty.rec2', 'recorder', [])))}));
  })()`);
  await new Promise((r) => setTimeout(r, 300));
  await emitKey('b', 'down');
  await new Promise((r) => setTimeout(r, 400));
  const t6 = await evalJs(`(() => ({ n: window.__mrrHost.runtime.adapter.events.length,
    caps: window.__mrrHost.manifest.capabilities }))()`);
  check('T6: 未申请任何能力的宠物收不到键盘事件', t6.n === 0 && t6.caps.length === 0, JSON.stringify(t6));

  // ---- T7 paused 不响应普通事件，恢复后正常 ----
  // 先换一只申请了全部能力的 recorder（T6 的 rec2 未申请能力，事件会被门控拦住）
  await evalJs(`(async () => {
    const h = window.__mrrHost;
    await h.mount(JSON.parse(${JSON.stringify(JSON.stringify(mkManifest('thirdparty.rec3', 'recorder')))}));
  })()`);
  await new Promise((r) => setTimeout(r, 300));
  await evalJs(`window.__mrrHost.runtime.pause()`);
  await emitKey('c', 'down');
  await new Promise((r) => setTimeout(r, 300));
  const t7a = await evalJs(`(() => ({ state: window.__mrrHost.runtime.state,
    n: window.__mrrHost.runtime.adapter.events.length }))()`);
  await evalJs(`window.__mrrHost.runtime.start()`);
  await emitKey('c', 'down');
  await new Promise((r) => setTimeout(r, 300));
  const t7b = await evalJs(`(() => ({ state: window.__mrrHost.runtime.state,
    n: window.__mrrHost.runtime.adapter.events.length }))()`);
  check('T7: paused 不分发普通事件，resume 后恢复', t7a.state === 'paused' && t7a.n === 0
    && t7b.state === 'running' && t7b.n === 1, JSON.stringify({ a: t7a, b: t7b }));

  // ---- T10: mouse.button 走 mouse.interaction 能力门控 ----
  await evalJs(`(async () => {
    const h = window.__mrrHost;
    await h.mount(JSON.parse(${JSON.stringify(JSON.stringify(mkManifest('thirdparty.rec4', 'recorder', ['keyboard.activity'])))}));
  })()`);
  await new Promise((r) => setTimeout(r, 300));
  await evalJs(`window.__test.emitEvent(JSON.stringify({type:'mouse.button',timestamp:Date.now(),source:'mouse',payload:{button:'left',state:'down'}}))`);
  await new Promise((r) => setTimeout(r, 300));
  const t10a = await evalJs(`(() => ({ n: window.__mrrHost.runtime.adapter.events.length,
    caps: window.__mrrHost.manifest.capabilities }))()`);
  check('T10: 未申请 mouse.interaction 的宠物收不到 mouse.button 事件',
    t10a.n === 0 && t10a.caps.join() === 'keyboard.activity', JSON.stringify(t10a));
  await evalJs(`(async () => {
    const h = window.__mrrHost;
    await h.mount(JSON.parse(${JSON.stringify(JSON.stringify(mkManifest('thirdparty.rec5', 'recorder', ['mouse.interaction'])))}));
  })()`);
  await new Promise((r) => setTimeout(r, 300));
  await evalJs(`window.__test.emitEvent(JSON.stringify({type:'mouse.button',timestamp:Date.now(),source:'mouse',payload:{button:'right',state:'up'}}))`);
  await new Promise((r) => setTimeout(r, 300));
  const t10b = await evalJs(`(() => { const evs = window.__mrrHost.runtime.adapter.events;
    return { n: evs.length, payload: evs.length ? evs[0].payload : null }; })()`);
  check('T10: 申请 mouse.interaction 后收到 mouse.button（含按键名与状态）',
    t10b.n === 1 && t10b.payload.button === 'right' && t10b.payload.state === 'up', JSON.stringify(t10b));

  // ---- T8 官方宠物键帽高亮不受影响（name 剥离边界不误伤官方） ----
  await evalJs(`(async () => { await window.__mrrHost.mount(JSON.parse(${JSON.stringify(JSON.stringify(CAT()))})); })()`);
  await new Promise((r) => setTimeout(r, 1200));
  await emitKey('a', 'down');
  await new Promise((r) => setTimeout(r, 400));
  const t8 = await evalJs(`(() => ({ official: window.__mrrHost.allowsKeyDetail,
    keyDown: !!document.querySelector('.key.down') }))()`);
  check('T8: 官方宠物按键名/键帽高亮不受影响', t8.official === true && t8.keyDown, JSON.stringify(t8));
  await emitKey('a', 'up');

  // ================= 静态钉住：真实 main.js / pet-host.js 关键实现 =================
  const mainSrc = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  check('静态: main.js 中 PET_LOAD_RESULT 确实经 guard 发送者校验',
    /ipcMain\.on\(CH\.PET_LOAD_RESULT,\s*guard\(/.test(mainSrc));
  const hostSrc = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/core/pet-host.js'), 'utf8');
  check('静态: pet-host.js 装载串行化 + 回滚静默装载确实存在',
    /this\._mountChain = Promise\.resolve\(\)/.test(hostSrc)
    && /\{ rollback: true, silent: true \}/.test(hostSrc));

  const fails = results.filter((r) => !r.ok).length;
  console.log(`\n== v0.3.2 稳定性回归: ${results.length - fails}/${results.length} 通过 ==`);
  win.destroy();
  app.exit(fails ? 1 : 0);
});
