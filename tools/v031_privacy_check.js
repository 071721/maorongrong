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
  settings.privacy = true;
  h.down({ keycode: 31 }); h.up({ keycode: 31 }); h.wheel({});
  check('隐私开: 键盘+滚轮事件全部截断（keydown 计数仍+1）',
    events.length === 1 && bumps === 2, `events=${events.length} bumps=${bumps}`);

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
