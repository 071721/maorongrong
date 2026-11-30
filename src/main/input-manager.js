/* 毛茸茸 v0.3 — Input Manager（主进程）
   统一接收操作系统输入（uiohook 键盘钩子 + 光标轮询），转成标准事件后
   交给 MainEventBus。渲染层不再直接接触原始输入对象。
   隐私模式在源头截断：keyboard.activity / mouse.wheel / mouse.button 根本不发出去；
   打字计数是本机独立功能（只记次数、不记内容），隐私模式下照常计。 */
'use strict';
const { screen } = require('electron');
const { TYPE, keyCategory } = require('../shared/event-types');

class InputManager {
  constructor({ eventBus, win, settingsWin, getSettings, bumpTypeCount }) {
    this.bus = eventBus;
    this.win = win;
    this.settingsWin = settingsWin;
    this.getSettings = getSettings;        // () => settings（实时读）
    this.bumpTypeCount = bumpTypeCount || (() => {});
    this.hook = null;
    this.handlers = null;
    this.pollTimer = null;
    this.lastCursor = null;
    this.drag = null;                      // 猫窗口拖动状态
    this.settingsDrag = null;              // 设置窗口拖动状态
    this.destroyed = false;
  }

  // 部分更新窗口引用：只覆盖显式传入的字段（undefined = 保持不变）。
  // 设置窗口创建/关闭时由 main.js 调用，同步 settingsWin；
  // 显式传 null 表示窗口已关闭，settingsFocused() 会因此返回 false。
  setWindows({ win, settingsWin } = {}) {
    if (win !== undefined) this.win = win;
    if (settingsWin !== undefined) this.settingsWin = settingsWin;
  }

  // 设置面板有焦点时完全忽略按键——否则在设置里打字会让宠物跟着一起敲。
  settingsFocused() {
    return !!(this.settingsWin && !this.settingsWin.isDestroyed() && this.settingsWin.isFocused());
  }

  start() {
    this.startKeyListener();
    this.startCursorPoller();
  }

  startKeyListener() {
    try {
      const { uIOhook, UiohookKey } = require('uiohook-napi');
      const keyNameMap = buildKeyNameMap(UiohookKey);
      this.hook = uIOhook;
      const priv = () => !!this.getSettings().privacy;
      // v0.3.6b：指定生效按键 —— 开启后只有列表里的键会触发宠物动作。
      // 计数（bumpTypeCount）不受影响：按了多少次照实记，只是宠物不响应。
      const activeOnly = () => !!this.getSettings().activeKeysOnly;
      const activeKeys = () => {
        const a = this.getSettings().activeKeys;
        return Array.isArray(a) ? a.map(String) : [];
      };
      const inActive = (name) => !activeOnly() || activeKeys().includes(name);
      this.handlers = {
        down: (e) => {
          if (this.settingsFocused()) return;
          const name = keyNameMap.get(e.keycode) || ('key:' + e.keycode);
          this.bumpTypeCount();
          if (priv()) return;                       // 隐私：源头截断
          if (!inActive(name)) return;              // 不在生效按键列表：宠物不动
          this.bus.emit(TYPE.KEYBOARD_ACTIVITY, {
            name,
            state: 'down',
            hand: handOf(name),
            keyCategory: keyCategory(name)
          }, 'keyboard');
        },
        up: (e) => {
          if (this.settingsFocused() || priv()) return;
          const name = keyNameMap.get(e.keycode) || ('key:' + e.keycode);
          if (!inActive(name)) return;
          this.bus.emit(TYPE.KEYBOARD_ACTIVITY, {
            name,
            state: 'up',
            hand: handOf(name),
            keyCategory: keyCategory(name)
          }, 'keyboard');
        },
        wheel: () => {
          if (this.settingsFocused() || priv()) return;
          this.bus.emit(TYPE.MOUSE_WHEEL, {}, 'mouse');
        },
        // v0.3.2：鼠标左右键监控（libuiohook 键码：1=左、2=右、4=中键）。
        // 与键盘/滚轮同策略：设置窗口有焦点或隐私模式下截断；
        // 鼠标拖拽状态重置照旧，不受截断影响。
        mousedown: (e) => {
          if (this.settingsFocused() || priv()) return;
          this.bus.emit(TYPE.MOUSE_BUTTON, { button: buttonName(e.button), state: 'down' }, 'mouse');
        },
        mouseup: (e) => {
          this.drag = null; this.settingsDrag = null;
          if (this.settingsFocused() || priv()) return;
          this.bus.emit(TYPE.MOUSE_BUTTON, { button: buttonName(e.button), state: 'up' }, 'mouse');
        }
      };
      uIOhook.on('keydown', this.handlers.down);
      uIOhook.on('keyup', this.handlers.up);
      uIOhook.on('wheel', this.handlers.wheel);
      uIOhook.on('mousedown', this.handlers.mousedown);
      uIOhook.on('mouseup', this.handlers.mouseup);
      uIOhook.start();
    } catch (err) {
      console.error('[pet] 键盘监听启动失败:', err);
      this.hook = null;
      this.handlers = null;
      throw err;   // 让调用方决定如何提示（key-error 事件）
    }
  }

  // 轮询鼠标位置：发给渲染层窗口内局部坐标（眼睛/爪子跟随），同时处理窗口拖动。
  // 频率自适应：活动时 25ms；轻量模式下鼠标静止 5 秒后降到 100ms。
  startCursorPoller() {
    let lastMoveAt = Date.now();
    const poll = () => {
      if (this.destroyed) return;
      const settings = this.getSettings();
      const idleMs = Date.now() - lastMoveAt;
      const interval = (settings.lightweight && idleMs > 5000) ? 100 : 25;
      const win = this.win;
      if (win && !win.isDestroyed()) {
        const p = screen.getCursorScreenPoint();       // DIP 逻辑坐标
        if (this.drag) {
          win.setPosition(Math.round(this.drag.wx + (p.x - this.drag.mx)),
                          Math.round(this.drag.wy + (p.y - this.drag.my)));
        }
        const sw = this.settingsWin;
        if (this.settingsDrag && sw && !sw.isDestroyed()) {
          sw.setPosition(Math.round(this.settingsDrag.wx + (p.x - this.settingsDrag.mx)),
                         Math.round(this.settingsDrag.wy + (p.y - this.settingsDrag.my)));
        }
        const moved = !this.lastCursor || Math.abs(p.x - this.lastCursor.x) > 1 || Math.abs(p.y - this.lastCursor.y) > 1;
        if (moved) {
          lastMoveAt = Date.now();
          this.lastCursor = p;
          // 窗口隐藏时不发送（眼睛/爪子反正看不见）；拖动位置照常处理
          if (win.isVisible()) {
            const b = win.getBounds();
            const d = screen.getDisplayNearestPoint(p);
            this.bus.emit(TYPE.MOUSE_MOVED, {
              x: p.x - b.x, y: p.y - b.y,
              sx: p.x - d.workArea.x, sy: p.y - d.workArea.y,
              sw: d.workAreaSize.width, sh: d.workAreaSize.height
            }, 'mouse');
          }
        }
      }
      this.pollTimer = setTimeout(poll, interval);
    };
    poll();
  }

  beginPetDrag() {
    if (this.getSettings().lock || !this.win || this.win.isDestroyed()) return;
    const b = this.win.getBounds();
    const p = screen.getCursorScreenPoint();
    this.drag = { mx: p.x, my: p.y, wx: b.x, wy: b.y };
  }
  endPetDrag() { this.drag = null; }
  beginSettingsDrag() {
    const sw = this.settingsWin;
    if (!sw || sw.isDestroyed()) return;
    // 最大化时拖标题栏不该把窗口挪出屏幕（Windows 最大化窗口 setPosition 无意义）
    if (typeof sw.isMaximized === 'function' && sw.isMaximized()) return;
    const b = sw.getBounds();
    const p = screen.getCursorScreenPoint();
    this.settingsDrag = { mx: p.x, my: p.y, wx: b.x, wy: b.y };
  }

  // 停止并销毁钩子（退出/窗口全关时调用；可重复调用）
  stop() {
    this.destroyed = true;
    if (this.pollTimer) { clearTimeout(this.pollTimer); this.pollTimer = null; }
    if (this.hook) {
      try {
        if (this.handlers) {
          this.hook.off('keydown', this.handlers.down);
          this.hook.off('keyup', this.handlers.up);
          this.hook.off('wheel', this.handlers.wheel);
          this.hook.off('mousedown', this.handlers.mousedown);
          this.hook.off('mouseup', this.handlers.mouseup);
        }
        this.hook.stop();
        this.hook.destroy();
      } catch (_) { /* ignore */ }
      this.hook = null;
      this.handlers = null;
    }
  }
}

// 鼠标键码 -> 名称（libuiohook：1=左、2=右、4=中；其余侧键原样编号）
function buttonName(code) {
  return code === 1 ? 'left' : code === 2 ? 'right' : code === 4 ? 'middle' : 'button' + code;
}

// 按键大致分左右手（v0.3 标准事件的 hand 字段；键盘转 180° 的镜像由适配器自己处理）
function handOf(name) {
  const LEFT = new Set(['`', '1', '2', '3', '4', '5', 'tab', 'q', 'w', 'e', 'r', 't',
    'caps lock', 'a', 's', 'd', 'f', 'g', 'left shift', 'z', 'x', 'c', 'v', 'b',
    'left control', 'left alt', 'left meta']);
  return LEFT.has(String(name)) ? 'left' : 'right';
}

function buildKeyNameMap(UiohookKey) {
  const m = new Map();
  const add = (code, name) => { if (typeof code === 'number') m.set(code, name); };
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach((c) => add(UiohookKey[c], c.toLowerCase()));
  '0123456789'.split('').forEach((c) => add(UiohookKey[c], c));
  // 小键盘（uiohook-napi 叫 Numpad0~9，不是 Kp0~9）：映射成主键盘同名的数字，
  // 这样「指定生效按键」里按 1，小键盘的 1 也能触发宠物动作。
  '0123456789'.split('').forEach((c) => add(UiohookKey['Numpad' + c], c));
  const special = {
    Space: 'space', Enter: 'enter', Backspace: 'backspace', Tab: 'tab',
    Escape: 'escape', CapsLock: 'caps lock',
    Shift: 'left shift', ShiftRight: 'right shift',
    Ctrl: 'left control', CtrlRight: 'right control',
    Alt: 'left alt', AltRight: 'right alt',
    Meta: 'left meta', MetaRight: 'right meta',
    ArrowLeft: 'left arrow', ArrowRight: 'right arrow',
    ArrowUp: 'up arrow', ArrowDown: 'down arrow',
    PageUp: 'page up', PageDown: 'page down', Home: 'home', End: 'end',
    Insert: 'insert', Delete: 'delete',
    Semicolon: ';', Equal: '=', Comma: ',', Minus: '-', Period: '.',
    Slash: '/', Backquote: '`', BracketLeft: '[', BracketRight: ']',
    Backslash: '\\', Quote: "'",
    // 小键盘符号键也映射到主键盘名字，分类时能识别成 digit / special
    NumpadEnter: 'enter', NumpadDecimal: '.', NumpadAdd: '+',
    NumpadSubtract: '-', NumpadMultiply: '*', NumpadDivide: '/'
  };
  Object.entries(special).forEach(([k, v]) => add(UiohookKey[k], v));
  return m;
}

module.exports = { InputManager };
