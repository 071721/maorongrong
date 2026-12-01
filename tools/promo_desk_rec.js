'use strict';
/* R02_桌面全景(7只) 的「干净桌面补录」素材采集。
   与旧版（promo_desk.py 贴 7 张定帧）的区别：7 只宠物是真的跑在 Electron 里、
   真的走 __test.emitEvent → PetHost.onEvent 分发链路，各自在自己的窗口里实时渲染，
   同时开 7 路 CDP screencast 各抓 7 秒。窗口仍然放在屏幕外（x 负数），
   所以既不会把用户的 ChatGPT 会话/授权弹窗拍进去，也不是摆拍定帧。
   输出：%TEMP%\mr-promo\frames\R02src\<adapter>\fXXXX.png + _stamps.json
   用法：electron tools/promo_desk_rec.js */
process.stdout.on('error', () => {});

const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

if (process.env.ELECTRON_RUN_AS_NODE) delete process.env.ELECTRON_RUN_AS_NODE;

const ROOT = path.join(__dirname, '..');
const OUT = path.join(app.getPath('temp'), 'mr-promo', 'frames', 'R02src');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DUR = 7000;          // 采 7 秒，合成端按 25fps 铺
const SAMPLE = 32;         // 采样间隔，与 promo_record.js 一致

const PETS = [
  { adapter: 'cat',        pet: 'cat',        settings: {} },
  { adapter: 'corgi',      pet: 'corgi',      settings: {} },
  { adapter: 'sphynx',     pet: 'sphynx',     settings: {} },
  { adapter: 'bengal',     pet: 'bengal',     settings: {} },
  { adapter: 'ragdoll',    pet: 'ragdoll',    settings: {} },
  { adapter: 'abyssinian', pet: 'abyssinian', settings: {} },
  // 缅因是猫咪 adapter + mainecoon 花纹（settings.js 的预设），单独传 settings
  { adapter: 'maine',      pet: 'cat',
    settings: { fur: '#aeb4b0', fur2: '#5c665f', fur3: '#8f968f', pattern: 'mainecoon',
                marks: [], pawColor: '#f2f1ea', armEdgeColor: '#3c4249',
                iris: '#8a9a4b', irisR: '#8a9a4b' } }
];
// 2026-12-01 修复：窗口高 632 时，斯芬克斯/孟加拉/阿比/缅因这 4 只的耳尖被窗口上沿裁掉
// （原始帧 alpha bbox 顶到 y=0，不是合成端切掉的）。加高到 760，四只耳尖回到画面内。
const WIN_W = 480, WIN_H = 760;

// 缅因猫走猫咪 adapter + 缅因花纹（与 promo_shot.js 的做法一致）
const PROPS = JSON.stringify({
  adapter: 'cat',
  settings: { sleepMin: 0, keyboardLayout: 'compact', whiteEdge: false,
              // 两排 4+3 构图：键盘摆在排与排之间会在半空"悬着"、还会切到下排的头，
              // 所以 R02 只拍猫本体，打字的手部动作由 keyboard.activity 驱动，不依赖键盘可见
              showKeyboard: false,
              // 7 只并排时 7 个小鼠标也成了噪点，一并关掉（只拍猫本体 + 打字的手）
              showMouse: false,
              // 7 只同时打字时每只头顶都挂同一个字母，画面太整齐 → 关掉字母提示
              showTypedLetter: false }
});

function cast(win, dir) {
  // 目录已在启动时整体清过一次：这里只建，不再逐路 rmSync
  // （7 路同时删同一个父目录的子目录会在 Windows 上撞 ENOTEMPTY）
  fs.mkdirSync(dir, { recursive: true });
  const dbg = win.webContents.debugger;
  dbg.attach('1.3');
  const stamps = [];
  let idx = 0, lastAt = 0, on = true;
  dbg.on('message', (e, method, params) => {
    if (method !== 'Page.screencastFrame') return;
    if (on) {
      const now = Date.now();
      if (now - lastAt >= SAMPLE) {
        lastAt = now;
        fs.writeFileSync(path.join(dir, 'f' + String(idx).padStart(4, '0') + '.png'),
          Buffer.from(params.data, 'base64'));
        stamps.push(now);
        idx += 1;
      }
    }
    dbg.sendCommand('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {});
  });
  dbg.sendCommand('Page.startScreencast', { format: 'png', quality: 100, everyNthFrame: 1 })
    .catch((e) => console.log('  cast-fail', String(e && e.message)));
  return {
    startAt: Date.now(),
    stop: async () => {
      on = false;
      await wait(100);
      try { await dbg.sendCommand('Page.stopScreencast'); } catch (_) {}
      try { dbg.detach(); } catch (_) {}
      return { stamps, frames: idx };
    }
  };
}

app.whenReady().then(async () => {
  try {
    process.env.TEST_PROPS = PROPS;
    fs.rmSync(OUT, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    fs.mkdirSync(OUT, { recursive: true });
    const wins = [];
    for (let i = 0; i < PETS.length; i++) {
      const pe = PETS[i];
      const win = new BrowserWindow({
        x: -3200 + i * 560, y: 0, width: WIN_W, height: WIN_H,
        show: true, transparent: true, frame: false, hasShadow: false,
        backgroundColor: '#00000000', skipTaskbar: true,
        webPreferences: {
          preload: path.join(__dirname, 'promo_stub.js'),
          contextIsolation: true, nodeIntegration: false, backgroundThrottling: false,
          additionalArguments: [
            '--pet=' + pe.pet,
            '--settings=' + encodeURIComponent(JSON.stringify(pe.settings || {}))
          ]
        }
      });
      await win.loadFile(path.join(ROOT, 'index.html'));
      await wait(900);
      // feline 那几个 adapter 的键盘是懒建的，初始 showKeyboard=false 没能吃掉，
      // 等它们挂好之后再推一次设置，把键盘 hide 掉（R02 只拍猫本体）
      await win.webContents.executeJavaScript(
        'window.cat && window.cat.applySettings && window.cat.applySettings({ showKeyboard: false })'
      ).catch(() => {});
      wins.push({ adapter: pe.adapter, win });
    }
    await wait(600);

    const casts = wins.map((x) => cast(x.win, path.join(OUT, x.adapter)));
    const js = (w) => w.webContents.executeJavaScript.bind(w.webContents);

    // 统一的动作脚本：第 1 秒集体抬头，之后 3 秒一起打字（各自左右手不同），
    // 最后 2.5 秒各自 idle —— 保证每只都有真实运动，不是静止贴图。
    const evFor = (w, event) => {
      const payload = JSON.stringify(Object.assign({ timestamp: Date.now(), source: 'promo' }, event));
      return js(w)('window.__test.emitEvent(' + JSON.stringify(payload) + ')').catch(() => {});
    };

    await wait(500);
    for (const { win } of wins) {
      await win.webContents.executeJavaScript('window.__catPose && window.__catPose.confirm && window.__catPose.confirm()').catch(() => {});
    }
    await wait(900);

    const letters = 'abcdefghijklmnopqrstuvwxyz';
    const t0 = Date.now();
    let k = 0;
    while (Date.now() - t0 < 3200) {
      const ch = letters[k % letters.length];
      const hand = (k % 2) ? 'right' : 'left';
      for (const { win } of wins) {
        await evFor(win, { type: 'keyboard.activity', payload: { name: ch, state: 'down', hand, keyCategory: 'letter' } });
      }
      await wait(70);
      for (const { win } of wins) {
        await evFor(win, { type: 'keyboard.activity', payload: { name: ch, state: 'up', hand, keyCategory: 'letter' } });
      }
      await wait(130);
      if (k % 8 === 0) {   // 打字过程中偶尔再压一次，防止懒建的键盘又冒出来
        for (const { win } of wins) {
          await win.webContents.executeJavaScript(
            'window.cat && window.cat.applySettings && window.cat.applySettings({ showKeyboard: false })'
          ).catch(() => {});
        }
      }
      k += 1;
    }

    await wait(DUR - 4700);
    let total = 0;
    for (const { adapter, c } of wins.map((x, i) => ({ adapter: x.adapter, c: casts[i] }))) {
      const r = await c.stop();
      total += r.frames;
      fs.writeFileSync(path.join(OUT, adapter, '_stamps.json'), JSON.stringify({
        id: 'R02src_' + adapter, w: WIN_W * 2, h: WIN_H * 2,
        frames: r.frames, stamps: r.stamps
      }));
      console.log('  rec', adapter, r.frames, 'frames');
    }
    for (const { win } of wins) { try { win.destroy(); } catch (_) {} }
    console.log('REC R02src total=' + total);
  } catch (e) {
    console.log('FAIL', String(e && e.stack || e));
  }
  app.quit();
});
