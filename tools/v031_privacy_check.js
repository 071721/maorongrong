// EPIPE 防护：输出管道被关掉（cmd 重定向窗口、日志查看器退出、CI 抓完就断）时，
// console.log 会抛 EPIPE 并把 Electron 主进程的「A JavaScript error」弹窗顶出来。
// 这些脚本只在开发机上跑，直接吞掉写失败，测试结果以退出码和日志为准。
process.stdout.on('error', () => {});
process.stderr.on('error', () => {});
/* v0.3.1 隐私边界回归（主进程级）：验证 InputManager 的事件截断与 payload 形状。
   用法: electron tools/v031_privacy_check.js
   不开全局钩子（uIOhook.start() 不调用），直接调用钩子处理函数模拟输入。 */
const { app } = require('electron');
const path = require('path');
const { InputManager } = require('../src/main/input-manager');
const { TYPE } = require('../src/shared/event-types');

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + String(detail).slice(0, 240) : ''}`);
};

app.whenReady().then(async () => {
  const events = [];
  const bus = { emit: (type, payload, source) => events.push({ type, payload, source }) };
  let bumps = 0;
  const settings = { privacy: false };
  const im = new InputManager({
    eventBus: bus, win: null, settingsWin: null,
    getSettings: () => settings, bumpTypeCount: () => bumps++
  });
  im.startKeyListener();            // 只注册处理函数，不 start 全局钩子
  const h = im.handlers;
  check('uiohook 处理函数注册成功', !!h);

  // 1. 隐私关：完整 payload（内部事件形态）
  h.down({ keycode: 30 });          // 30 = A
  const e1 = events[events.length - 1];
  check('隐私关: 键盘事件带 name/hand/keyCategory/state',
    events.length === 1 && e1.type === TYPE.KEYBOARD_ACTIVITY
    && e1.payload.name === 'a' && e1.payload.hand === 'left'
    && e1.payload.keyCategory === 'letter' && e1.payload.state === 'down',
    JSON.stringify(e1));

  // 2. 隐私开：源头截断，键盘/滚轮事件根本不进事件流；打字计数只统计 keydown
  //   v0.6（修复清单 P1-2）：隐私一开，之前已经广播出去的 down 必须补一条配对的 up，
  //   否则宠物会把那只键按死。所以这里允许 events 多出 1 条「a 的 up」，
  //   而被隐私拦下的 b（keycode 31）与滚轮一条都不许出现。
  settings.privacy = true;
  h.down({ keycode: 31 }); h.up({ keycode: 31 }); h.wheel({});
  const e2flush = events[events.length - 1];
  check('隐私开: 新输入全部截断，已按下的 a 被配对松开',
    events.length === 2 && bumps === 2
    && e2flush.payload && e2flush.payload.name === 'a' && e2flush.payload.state === 'up',
    `events=${events.length} bumps=${bumps} last=${JSON.stringify(e2flush)}`);

  // 3. 隐私恢复
  settings.privacy = false;
  h.up({ keycode: 30 });
  const e3 = events[events.length - 1];
  check('隐私恢复: 事件恢复上报',
    events.length === 2 && e3.payload.state === 'up', JSON.stringify(e3));

  // 4. 滚轮（隐私关）
  h.wheel({});
  check('隐私关: 滚轮事件正常', events.length === 3 && events[2].type === TYPE.MOUSE_WHEEL);

  // 5. 设置窗口有焦点：键盘+滚轮全部忽略（且不计入打字数——v0.3.0 原有行为）
  im.setWindows({ settingsWin: { isDestroyed: () => false, isFocused: () => true } });
  h.down({ keycode: 32 }); h.wheel({});
  check('设置窗口有焦点: 输入全部忽略',
    events.length === 3 && bumps === 2, `events=${events.length} bumps=${bumps}`);

  // 6. 设置窗口关闭：恢复正常
  im.setWindows({ settingsWin: null });
  h.down({ keycode: 32 });
  check('设置窗口关闭后恢复输入上报', events.length === 4);

  im.stop();
  const fails = results.filter((r) => !r.ok).length;
  console.log(`\n== v0.3.1 隐私回归: ${results.length - fails}/${results.length} 通过 ==`);
  app.exit(fails ? 1 : 0);
});
