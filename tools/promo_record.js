'use strict';
/* 毛茸茸宣传片 · 录屏器（v0.4.5 实拍级：真实 index.html + 真实适配器渲染 + 标准事件注入）。
   逐帧 capturePage（带 alpha）落盘到 %TEMP%\mr-promo\frames\<段>\，由 tools/promo_compose.py 合成到 1080p。
   用法：electron tools/promo_record.js --only=R01,R03   （不传 --only 则全跑）
   说明：窗口放在屏外，不干扰桌面；键盘/鼠标事件走 __test.emitEvent → PetHost.onEvent 的真实分发链路，
         情绪/舔毛/打盹走 __catPose.mood/groom 等演示钩子（与应用内「演示一下」同源）。 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

// 不用 disableHardwareAcceleration：软件渲染 SVG 只跑到 ~4fps，录出来会卡顿
process.stdout.on('error', () => {});

const ROOT = path.join(__dirname, '..');
const OUT = path.join(os.tmpdir(), 'mr-promo', 'frames');
const FPS_WAIT = 40;
const onlyArg = (process.argv.find((a) => a.startsWith('--only=')) || '').replace('--only=', '');
const only = onlyArg ? onlyArg.split(',') : null;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

// 每段：w/h 为 CSS 窗口尺寸（DPR=2 时输出 2 倍像素），props 进 TEST_PROPS
const CLIPS = [
  {
    id: 'R01_待机抬头', w: 480, h: 632, props: { adapter: 'cat', settings: { sleepMin: 0 } },
    run: async (c) => {
      await c.wait(1000);
      await c.js('window.__catPose && window.__catPose.confirm()');
      await c.wait(3600);
    }
  },
  {
    id: 'R03_打字65', w: 480, h: 632, props: { adapter: 'cat', settings: { sleepMin: 0, keyboardLayout: 'compact' } },
    run: async (c) => {
      await c.wait(600);
      for (let i = 0; i < 30; i++) {
        const ch = LETTERS[Math.floor(Math.random() * LETTERS.length)];
        const hand = i % 2 ? 'right' : 'left';
        await c.ev({ type: 'keyboard.activity', payload: { name: ch, state: 'down', hand, keyCategory: 'letter' } });
        await c.wait(55);
        await c.ev({ type: 'keyboard.activity', payload: { name: ch, state: 'up', hand, keyCategory: 'letter' } });
        await c.wait(85);
      }
      await c.wait(400);
    }
  },
  {
    id: 'R04_打字108', w: 480, h: 632, props: { adapter: 'cat', settings: { sleepMin: 0, keyboardLayout: 'full' } },
    run: async (c) => {
      await c.wait(600);
      for (let i = 0; i < 30; i++) {
        const ch = LETTERS[Math.floor(Math.random() * LETTERS.length)];
        const hand = i % 2 ? 'right' : 'left';
        await c.ev({ type: 'keyboard.activity', payload: { name: ch, state: 'down', hand, keyCategory: 'letter' } });
        await c.wait(55);
        await c.ev({ type: 'keyboard.activity', payload: { name: ch, state: 'up', hand, keyCategory: 'letter' } });
        await c.wait(85);
      }
      await c.wait(400);
    }
  },
  {
    id: 'R05_滚轮', w: 480, h: 632, props: { adapter: 'cat', settings: { sleepMin: 0 } },
    run: async (c) => {
      await c.wait(500);
      // 视线先挪到鼠标那侧，再连续滚
      await c.ev({ type: 'mouse.moved', payload: { x: 1500, y: 700, sx: 1920, sy: 1080, sw: 1920, sh: 1080 } });
      await c.wait(400);
      for (let i = 0; i < 26; i++) {
        await c.ev({ type: 'mouse.wheel', payload: {} });
        await c.wait(170);
      }
      await c.wait(400);
    }
  },
  {
    id: 'R06_三键气泡', w: 480, h: 632, props: { adapter: 'cat', settings: { sleepMin: 0, clickBubble: true } },
    run: async (c) => {
      await c.wait(500);
      for (const b of ['left', 'middle', 'right']) {
        await c.ev({ type: 'mouse.button', payload: { button: b, state: 'down' } });
        await c.wait(120);
        await c.ev({ type: 'mouse.button', payload: { button: b, state: 'up' } });
        await c.wait(880);
      }
      await c.wait(300);
    }
  },
  {
    id: 'R07_摸头', w: 480, h: 632, props: { adapter: 'cat', settings: { sleepMin: 0 } },
    run: async (c) => {
      await c.wait(500);
      await c.js('window.__catPose && window.__catPose.happy(true)');
      await c.wait(3000);
      await c.js('window.__catPose && window.__catPose.happy(false)');
      await c.wait(400);
    }
  },
  {
    id: 'R08_呼噜', w: 480, h: 632, props: { adapter: 'cat', settings: { sleepMin: 0 } },
    run: async (c) => {
      await c.wait(400);
      for (let i = 0; i < 3; i++) {
        await c.js("window.__catPose && window.__catPose.mood('touch')");
        await c.wait(520);
      }
      await c.wait(4200);
    }
  },
  {
    id: 'R09_脸红', w: 480, h: 632, props: { adapter: 'cat', settings: { sleepMin: 0 } },
    run: async (c) => {
      await c.wait(400);
      for (let i = 0; i < 5; i++) {
        await c.js("window.__catPose && window.__catPose.mood('touch')");
        await c.wait(450);
      }
      await c.wait(3000);
    }
  },
  {
    id: 'R10_打盹', w: 480, h: 632, props: { adapter: 'cat', settings: { sleepMin: 0 } },
    run: async (c) => {
      await c.wait(400);
      await c.js("window.__catPose && window.__catPose.mood('doze')");
      await c.wait(4000);
    }
  },
  {
    id: 'R11_起床气', w: 480, h: 632, props: { adapter: 'cat', settings: { sleepMin: 0 } },
    run: async (c) => {
      await c.wait(400);
      await c.js('window.__catPose && window.__catPose.sleep()');
      await c.wait(3600);          // 真睡沉：闭眼、头歪、飘 Z 都出来
      // 睡着时被键盘吵醒 → 起床气（真实链路：goSleep → 按键 pressCode → wakeUp(true)）
      await c.ev({ type: 'keyboard.activity', payload: { name: 'a', state: 'down', hand: 'left', keyCategory: 'letter' } });
      await c.wait(120);
      await c.ev({ type: 'keyboard.activity', payload: { name: 'a', state: 'up', hand: 'left', keyCategory: 'letter' } });
      await c.wait(2900);          // 起床气 2.6 秒整段收进来，多留 0.3 秒落地
    }
  },
  {
    id: 'R12_犯困睡', w: 480, h: 632, props: { adapter: 'cat', settings: { sleepMin: 0 } },
    run: async (c) => {
      await c.wait(300);
      await c.js('window.__catPose && window.__catPose.sleep()');
      await c.wait(5000);
    }
  },
  {
    id: 'R13_舔毛', w: 480, h: 632, props: { adapter: 'cat', settings: { sleepMin: 0 } },
    run: async (c) => {
      await c.wait(300);
      await c.js("window.__catPose && window.__catPose.groom('L', true)");
      await c.wait(6000);
    }
  },
  {
    id: 'R14_隐私模式', w: 480, h: 632, props: { adapter: 'cat', settings: { sleepMin: 0, privacy: false } },
    run: async (c) => {
      await c.wait(800);
      await c.js("window.__test.setState(JSON.stringify({ privacy: true }))");
      await c.wait(3800);
    }
  },
  {
    id: 'R15_密码遮蔽', w: 480, h: 632, props: { adapter: 'cat', settings: { sleepMin: 0, showKeyboard: true } },
    run: async (c) => {
      await c.wait(600);
      await c.ev({ type: 'runtime.secure', payload: { on: true } });
      await c.wait(3800);
    }
  }
];

async function recordClip(clip) {
  process.env.TEST_PROPS = JSON.stringify(clip.props || {});
  const win = new BrowserWindow({
    x: -3200, y: 0, width: clip.w, height: clip.h, show: true, transparent: true, frame: false,
    hasShadow: false, backgroundColor: '#00000000', skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'promo_stub.js'),
      contextIsolation: true, nodeIntegration: false, backgroundThrottling: false,
      disableBlinkFeatures: 'Auxclick'
    }
  });
  await win.loadFile(path.join(ROOT, 'index.html'));
  await wait(1200);
  const dir = path.join(OUT, clip.id);
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 120 });
  fs.mkdirSync(dir, { recursive: true });

  let recording = true;
  const stamps = [];
  const js = (code) => win.webContents.executeJavaScript(code).catch((e) => {
    console.log('  SCRIPT-ERROR', String(e && e.message || e).slice(0, 160)); return null;
  });
  const ev = (event) => js("window.__test.emitEvent(" + JSON.stringify(JSON.stringify(
    Object.assign({ timestamp: Date.now(), source: 'promo' }, event))) + ")");
  const ctx = { js, ev, wait };

  // 采集：CDP screencast（PNG 带 alpha，实测 ~59fps；按 32ms 采样到 ~30fps）
  const dbg = win.webContents.debugger;
  dbg.attach('1.3');
  let idx = 0, lastAt = 0;
  dbg.on('message', (e, method, params) => {
    if (method !== 'Page.screencastFrame') return;
    if (recording) {
      const now = Date.now();
      if (now - lastAt >= 32) {
        lastAt = now;
        fs.writeFileSync(path.join(dir, 'f' + String(idx).padStart(4, '0') + '.png'),
          Buffer.from(params.data, 'base64'));
        stamps.push(now);
        idx += 1;
      }
    }
    dbg.sendCommand('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => {});
  });
  await dbg.sendCommand('Page.startScreencast', { format: 'png', quality: 100, everyNthFrame: 1 });

  await wait(300);
  await clip.run(ctx);
  recording = false;
  await wait(120);
  await dbg.sendCommand('Page.stopScreencast').catch(() => {});
  try { dbg.detach(); } catch (_) {}
  win.destroy();
  fs.writeFileSync(path.join(dir, '_stamps.json'), JSON.stringify({
    id: clip.id, w: clip.w, h: clip.h, frames: stamps.length,
    stamps, size: img0Size(dir)
  }));
  console.log('REC ' + clip.id + '  frames=' + stamps.length);
  await wait(150);
}

function img0Size(dir) {
  try {
    const first = fs.readdirSync(dir).filter((f) => f.endsWith('.png')).sort()[0];
    if (!first) return null;
    // PNG IHDR: width/height at byte 16/20
    const buf = fs.readFileSync(path.join(dir, first));
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  } catch (_) { return null; }
}

app.whenReady().then(async () => {
  const list = only ? CLIPS.filter((c) => only.includes(c.id.slice(0, 3))) : CLIPS;
  console.log('CLIPS ' + list.map((c) => c.id).join(' | '));
  for (const clip of list) {
    try { await recordClip(clip); } catch (e) { console.log('FAIL ' + clip.id + ' ' + (e && e.message)); }
  }
  app.exit(0);
});
