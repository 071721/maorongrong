// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.3 回归验证（离屏）：架构迁移后猫咪视觉与交互不变 + 柯基可用 + 切换干净。
   用法: electron tools/v03_check.js out_prefix
   产出: <prefix>-cat.png / <prefix>-cat-typing.png / <prefix>-corgi.png
         / <prefix>-corgi-typing.png，并在 stdout 打印检查结果。 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const prefix = process.argv[2] || 'v03';
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
};

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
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
    if (msg) console.log('[renderer]', msg);
  });
  await new Promise((r) => setTimeout(r, 1400));

  const evalJs = (code) => win.webContents.executeJavaScript(code)
    .catch((e) => { console.log('SCRIPT-ERROR:', String(e && e.message || e).slice(0, 300)); return null; });

  // ---- 1. 猫咪挂载与渲染循环 ----
  const s1 = await evalJs(`(() => {
    const h = window.__mrrHost;
    return {
      state: h && h.runtime.state,
      adapter: h && h.runtime.adapter && h.runtime.adapter.id,
      err: document.getElementById('err').textContent
    };
  })()`);
  check('cat mounted', s1.state === 'running' && s1.adapter === 'cat', JSON.stringify(s1));

  // 帧计数：rAF 循环确实在跑（先在页面里装个计数器）
  await evalJs(`(function(){
    let n = 0;
    const loop = () => { n++; requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    window.__frames = () => n;
  })()`);
  await new Promise((r) => setTimeout(r, 400));
  const f1 = await evalJs('window.__frames()');
  await new Promise((r) => setTimeout(r, 400));
  const f2 = await evalJs('window.__frames()');
  check('cat rAF loop running', f2 > f1, `frames ${f1} -> ${f2}`);

  // ---- 2. 打字事件：键帽下沉 + 爪子移动 ----
  await evalJs(`window.__test.emitEvent(JSON.stringify({type:'keyboard.activity', timestamp:Date.now(), source:'platform', payload:{name:'a', state:'down', hand:'left', keyCategory:'letter'}}))`);
  await new Promise((r) => setTimeout(r, 700));
  const s2 = await evalJs(`(() => {
    const key = document.querySelector('.key.down');
    const paw = document.getElementById('paw-L');
    return {
      keyDown: !!key,
      code: key ? key.dataset.code : null,
      pawMoved: paw ? paw.getAttribute('transform') : null,
      typed: document.getElementById('typed').textContent
    };
  })()`);
  check('cat typing: key highlight + paw', s2.keyDown && s2.code === 'KeyA' && !!s2.pawMoved, JSON.stringify(s2));
  const shot1 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname, '..', `${prefix}-cat-typing.png`), shot1.toPNG());

  await evalJs(`window.__test.emitEvent(JSON.stringify({type:'keyboard.activity', timestamp:Date.now(), source:'platform', payload:{name:'a', state:'up', hand:'left', keyCategory:'letter'}}))`);

  // ---- 3. 猫咪 idle 截图（肉眼比对基线） ----
  await new Promise((r) => setTimeout(r, 600));
  const shot2 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname, '..', `${prefix}-cat.png`), shot2.toPNG());

  // ---- 4. 切换到柯基（走 host.mount，与真实切换路径一致） ----
  const CORGI_MANIFEST = '{"manifestVersion":1,"id":"official.corgi.default","name":{"zh-CN":"柯基"},"version":"1.0.0","author":"t","runtime":{"adapter":"corgi","minVersion":"0.3.0"},"appearance":{"type":"svg"},"animations":{"idle":{"type":"native"}},"capabilities":["keyboard.activity"]}';
  const mountResult = await evalJs(`(async () => {
    try { await window.__mrrHost.mount(JSON.parse(${JSON.stringify(CORGI_MANIFEST)})); return 'ok'; }
    catch (e) { return 'err:' + (e && e.message || e); }
  })()`);
  console.log('mount corgi ->', mountResult);
  await new Promise((r) => setTimeout(r, 1200));
  const s3 = await evalJs(`(() => {
    const h = window.__mrrHost;
    return {
      state: h.runtime.state,
      adapter: h.runtime.adapter && h.runtime.adapter.id,
      catHidden: document.getElementById('pet-cat').style.display === 'none',
      corgiShown: document.getElementById('pet-corgi').style.display !== 'none',
      catPoseGone: !window.__catPose,
      corgiPose: !!window.__corgiPose
    };
  })()`);
  check('switch to corgi', s3.state === 'running' && s3.adapter === 'corgi'
    && s3.catHidden && s3.corgiShown && s3.catPoseGone && s3.corgiPose, JSON.stringify(s3));

  // 柯基 rAF 循环 + 打字
  await evalJs(`window.__test.emitEvent(JSON.stringify({type:'keyboard.activity', timestamp:Date.now(), source:'platform', payload:{name:'l', state:'down', hand:'right', keyCategory:'letter'}}))`);
  await new Promise((r) => setTimeout(r, 700));
  const s4 = await evalJs(`(() => {
    const key = document.querySelector('#cg-keyboard .key.down');
    const paw = document.getElementById('cg-pawR');
    return {
      keyDown: !!key,
      code: key ? key.dataset.code : null,
      pawMoved: paw ? paw.getAttribute('transform') : null
    };
  })()`);
  check('corgi typing: key highlight + paw', s4.keyDown && s4.code === 'KeyL' && !!s4.pawMoved, JSON.stringify(s4));
  const shot3 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname, '..', `${prefix}-corgi-typing.png`), shot3.toPNG());
  await evalJs(`window.__test.emitEvent(JSON.stringify({type:'keyboard.activity', timestamp:Date.now(), source:'platform', payload:{name:'l', state:'up', hand:'right', keyCategory:'letter'}}))`);

  // ---- 5. 柯基睡觉（sleep 动画 + zzz） ----
  await evalJs(`window.__corgiPose && window.__corgiPose.sleep()`);
  await new Promise((r) => setTimeout(r, 1600));
  const s5 = await evalJs(`(() => {
    const zzz = document.getElementById('cg-zzz');
    return { sleeping: document.body.classList.contains('sleeping'),
             zzzAnim: zzz ? getComputedStyle(zzz).animationName : null };
  })()`);
  check('corgi sleep + zzz', s5.sleeping && s5.zzzAnim === 'zzz-rise', JSON.stringify(s5));
  const shot4 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname, '..', `${prefix}-corgi-sleep.png`), shot4.toPNG());
  await evalJs(`window.__corgiPose && window.__corgiPose.wake()`);

  // ---- 6. 切回猫咪：不残留 ----
  const CAT_MANIFEST = '{"manifestVersion":1,"id":"official.cat.default","name":{"zh-CN":"毛茸茸"},"version":"1.0.0","author":"t","runtime":{"adapter":"cat","minVersion":"0.3.0"},"appearance":{"type":"svg"},"animations":{"idle":{"type":"native"}},"capabilities":["keyboard.activity"]}';
  const mountBack = await evalJs(`(async () => {
    try { await window.__mrrHost.mount(JSON.parse(${JSON.stringify(CAT_MANIFEST)})); return 'ok'; }
    catch (e) { return 'err:' + (e && e.message || e); }
  })()`);
  console.log('mount cat ->', mountBack);
  await new Promise((r) => setTimeout(r, 1200));
  const s6 = await evalJs(`(() => {
    const h = window.__mrrHost;
    return {
      adapter: h.runtime.adapter && h.runtime.adapter.id,
      corgiHidden: document.getElementById('pet-corgi').style.display === 'none',
      catShown: document.getElementById('pet-cat').style.display !== 'none',
      corgiPoseGone: !window.__corgiPose,
      catPoseBack: !!window.__catPose
    };
  })()`);
  check('switch back to cat, no residue', s6.adapter === 'cat' && s6.corgiHidden
    && s6.catShown && s6.corgiPoseGone && s6.catPoseBack, JSON.stringify(s6));

  // ---- 7. 猫咪睡觉（迁移回归：__catPose 链路仍工作） ----
  await evalJs(`window.__catPose && window.__catPose.sleep()`);
  await new Promise((r) => setTimeout(r, 1800));
  const s7 = await evalJs(`document.body.classList.contains('sleeping')`);
  check('cat sleep regression', s7 === true);
  const shot5 = await win.webContents.capturePage();
  fs.writeFileSync(path.join(__dirname, '..', `${prefix}-cat-sleep.png`), shot5.toPNG());

  const fails = results.filter((r) => !r.ok).length;
  console.log(`\\n== v0.3 回归: ${results.length - fails}/${results.length} 通过 ==`);
  win.destroy();
  app.exit(fails ? 1 : 0);
});
