// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.3.4 回归（离屏）：四只新猫（无毛猫 / 豹猫 / 布偶猫 / 阿比西尼亚猫）
   1) 四个宠物包的 manifest 能过校验器，适配器在 KNOWN_ADAPTERS 里
   2) 画布节点契约齐全（feline-adapter 靠前缀取节点）
   3) 渲染：挂载后只有自己的画布可见、键盘道具建好、打字时爪子落到键位上
   4) 睡着时眼睛闭起来、Zzz 浮出来；切回柯基不留残影
   用法: electron tools/v034_check.js */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const { loadManifestFile, KNOWN_ADAPTERS } = require(path.join(ROOT, 'src', 'shared', 'pet-schema'));

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 240) : ''}`);
};

const mk = (id, adapter, name) => JSON.stringify({
  manifestVersion: 1, id, name: { 'zh-CN': name }, version: '1.0.0', author: 't',
  runtime: { adapter, minVersion: '0.3.0' }, appearance: { type: 'svg' },
  animations: { idle: { type: 'native' } },
  capabilities: ['keyboard.activity', 'mouse.position', 'mouse.interaction']
});

const NEW_PETS = [
  { adapter: 'sphynx', species: 'cat', stage: 'pet-sphynx', p: 'sp', pose: '__sphynxPose' },
  { adapter: 'bengal', species: 'cat', stage: 'pet-bengal', p: 'bg', pose: '__bengalPose' },
  { adapter: 'ragdoll', species: 'cat', stage: 'pet-ragdoll', p: 'rd', pose: '__ragdollPose' },
  { adapter: 'abyssinian', species: 'cat', stage: 'pet-abyssinian', p: 'ab', pose: '__abyssinianPose' }
];

// 前缀契约：缺任何一个，feline-adapter 就会安静地不动（不报错，只不画）
const NODE_IDS = (p) => [
  'rig', 'bodyg', 'body', 'tailg', 'tail', 'head', 'earL', 'earR',
  'eyeL', 'eyeR', 'pupilL', 'pupilR', 'glintL', 'glintR',
  'armL', 'armL-body', 'armL-edge', 'pawL-g', 'pawL',
  'armR', 'armR-body', 'armR-edge', 'pawR-g', 'pawR', 'zzz',
  'keyboard', 'mouse'
];

const DESCRIBE = (p) => `(() => {
  const g = (s) => document.getElementById(${JSON.stringify(p)} + '-' + s);
  const stages = Array.from(document.querySelectorAll('.pet-stage'));
  return {
    vis: stages.filter((el) => el.style.display !== 'none').map((el) => el.id),
    keys: document.querySelectorAll('#${p}-keyboard .key').length,
    pawR: (g('pawR-g') || {}).getAttribute ? g('pawR-g').getAttribute('transform') : null,
    pawL: (g('pawL-g') || {}).getAttribute ? g('pawL-g').getAttribute('transform') : null,
    eyeL: (g('eyeL') || {}).getAttribute ? g('eyeL').getAttribute('transform') : null,
    zzz: (g('zzz') || {}).getAttribute ? g('zzz').getAttribute('opacity') : null,
    adapter: window.__mrrHost && window.__mrrHost.runtime.adapter && window.__mrrHost.runtime.adapter.id
  };
})()`;

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  // ================= A. 静态：包 + 契约 =================
  for (const pet of NEW_PETS) {
    const dir = path.join(ROOT, 'pets', 'official', pet.adapter);
    const res = loadManifestFile(path.join(dir, 'manifest.json'));
    check(`A-${pet.adapter}: manifest 通过校验（adapter=${pet.adapter}、物种=${pet.species}、五种语言名字齐全）`,
      res.ok && res.manifest.runtime.adapter === pet.adapter
      && res.manifest.species === pet.species
      && ['zh-CN', 'zh-TW', 'en-US', 'ja', 'ko'].every((k) => res.manifest.name[k]),
      res.ok ? JSON.stringify(res.manifest.name) : JSON.stringify(res.errors));
    check(`A-${pet.adapter}: 适配器已登记在 KNOWN_ADAPTERS`,
      KNOWN_ADAPTERS.includes(pet.adapter), KNOWN_ADAPTERS.join('/'));
    check(`A-${pet.adapter}: 设置页缩略图存在`,
      fs.existsSync(path.join(ROOT, 'assets', 'pets', pet.adapter + '.png')));
  }
  {
    // 卡片只按物种分：柯基是狗狗，其余都是猫咪的花色
    const list = ['cat', 'corgi', 'sphynx', 'bengal', 'ragdoll', 'abyssinian'];
    const got = list.map((seg) => {
      const res = loadManifestFile(path.join(ROOT, 'pets', 'official', seg, 'manifest.json'));
      return res.ok && res.manifest.species === (seg === 'corgi' ? 'dog' : 'cat');
    });
    check('A-species: 六个包都归到猫咪/狗狗两个物种，柯基是唯一狗狗',
      got.every(Boolean), JSON.stringify(got));
  }
  {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    for (const pet of NEW_PETS) {
      const missing = NODE_IDS(pet.p).filter((s) => !html.includes('id="' + pet.p + '-' + s + '"'));
      check(`A-${pet.adapter}: 画布节点契约齐全（${NODE_IDS(pet.p).length} 个 id）`,
        missing.length === 0, missing.join(',') || 'ok');
      check(`A-${pet.adapter}: 舞台容器 #${pet.stage} 存在且是 .pet-stage`,
        html.includes('id="' + pet.stage + '" class="pet-stage"'));
    }
  }

  // ================= B. 渲染：挂载 / 打字 / 睡觉 =================
  const win = new BrowserWindow({
    x: -2200, y: 0, width: 380, height: 500, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'glint_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false
    }
  });
  win.webContents.on('console-message', (...args) => {
    const msg = args.find((a) => typeof a === 'string' && a.length > 0 && !/^file:|^http|Security Warning/.test(a));
    if (msg && /error|失败|Cannot|undefined/.test(msg)) console.log('[renderer]', String(msg).slice(0, 200));
  });
  await win.loadFile(path.join(ROOT, 'index.html'));
  await new Promise((r) => setTimeout(r, 1500));

  const js = (code) => win.webContents.executeJavaScript(code)
    .catch((e) => { console.log('SCRIPT-ERROR:', String(e && e.message || e).slice(0, 300)); return null; });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (name, state) => js(`window.__test.emitEvent(JSON.stringify({
    type: 'keyboard.activity', timestamp: Date.now(), source: 'platform',
    payload: { name: ${JSON.stringify(name)}, state: '${state}', hand: 'left', keyCategory: 'letter' } }))`);

  for (const pet of NEW_PETS) {
    await js(`(async () => { await window.__mrrHost.mount(${mk('official.' + pet.adapter + '.default', pet.adapter, pet.adapter)}); })()`).catch(() => {});
    await js(`(async () => { await window.__mrrHost.mount(${JSON.stringify(JSON.parse(mk('official.' + pet.adapter + '.default', pet.adapter, pet.adapter)))}); })()`);
    await wait(700);
    const d0 = await js(DESCRIBE(pet.p));
    check(`B-${pet.adapter}: 挂载后只有自己的画布可见`,
      d0 && d0.adapter === pet.adapter && d0.vis.length === 1 && d0.vis[0] === pet.stage,
      JSON.stringify(d0 && { adapter: d0.adapter, vis: d0.vis }));
    check(`B-${pet.adapter}: 键盘道具建好（60 个键位）`,
      d0 && d0.keys === 60, d0 && d0.keys);

    // 打字：按下的键映射到 R 爪（键盘翻转后左手的键归右爪）
    await key('a', 'down'); await key('s', 'down');
    await wait(420);
    const dBusy = await js(DESCRIBE(pet.p));
    check(`B-${pet.adapter}: 打字时爪子落到键位上（爪心位移）`,
      dBusy && d0 && dBusy.pawR !== d0.pawR, JSON.stringify({ before: d0 && d0.pawR, after: dBusy && dBusy.pawR }));
    await key('a', 'up'); await key('s', 'up');
    await wait(600);
    const dRest = await js(DESCRIBE(pet.p));
    check(`B-${pet.adapter}: 松键后爪子回到静止位`,
      dRest && d0 && Math.abs(parseFloat((dRest.pawR.match(/translate\(([-\d.]+)/) || [0, 99])[1])) < 2.5,
      dRest && dRest.pawR);

    // 睡觉：眼睛闭起来 + Zzz
    await js(`window.${pet.pose.replace('__', '')}`).catch(() => {});
    await js(`${pet.pose} && ${pet.pose}.sleep()`);
    await wait(1400);
    const dSleep = await js(DESCRIBE(pet.p));
    const scaleY = dSleep && /scale\(1 ([-\d.]+)\)/.exec(dSleep.eyeL || '');
    check(`B-${pet.adapter}: 睡着时眼睛闭合（scaleY < 0.25）且 Zzz 浮出`,
      !!scaleY && parseFloat(scaleY[1]) < 0.25 && parseFloat(dSleep.zzz) > 0.9,
      JSON.stringify({ eyeL: dSleep && dSleep.eyeL, zzz: dSleep && dSleep.zzz }));
    await js(`${pet.pose} && ${pet.pose}.wake()`);
    await wait(700);
  }

  // 切回柯基：三块画布互斥，不残留
  const corgiManifest = mk('official.corgi.default', 'corgi', '柯基');
  await js(`(async () => { await window.__mrrHost.mount(${corgiManifest}); })()`);
  await wait(700);
  const vis = await js(`(() => ({
    vis: Array.from(document.querySelectorAll('.pet-stage')).filter((el) => el.style.display !== 'none').map((el) => el.id),
    adapter: window.__mrrHost.runtime.adapter && window.__mrrHost.runtime.adapter.id,
    poses: [!!window.__sphynxPose, !!window.__bengalPose, !!window.__ragdollPose, !!window.__abyssinianPose]
  }))()`);
  check('C1: 切回柯基后只剩柯基画布，四只新猫的验证钩子已清掉',
    vis && vis.adapter === 'corgi' && vis.vis.length === 1 && vis.vis[0] === 'pet-corgi'
    && vis.poses.every((x) => x === false), JSON.stringify(vis));

  const passed = results.filter((r) => r.ok).length;
  console.log(`\n== v0.3.4 回归: ${passed}/${results.length} 通过 ==`);
  if (passed !== results.length) console.log('失败项: ' + results.filter((r) => !r.ok).map((r) => r.name).join('; '));
  app.exit(passed === results.length ? 0 : 1);
});
