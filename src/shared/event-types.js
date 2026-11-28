/* 毛茸茸 v0.3 — 标准事件类型与动画优先级（平台级常量，主进程/渲染层共用）
   UMD：主进程 require()，渲染层挂 window.MRREvents */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRREvents = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {

  // 四大类标准事件：keyboard / mouse / pet / runtime（system 空闲事件 v0.3 由睡眠逻辑代管）
  const TYPE = {
    KEYBOARD_ACTIVITY: 'keyboard.activity',   // payload: { hand, keyCategory, name, state }
    MOUSE_MOVED: 'mouse.moved',               // payload: { x, y, sx, sy, sw, sh }
    MOUSE_WHEEL: 'mouse.wheel',               // payload: {}
    PET_CLICKED: 'pet.clicked',               // payload: { x, y }
    PET_DRAGGED: 'pet.dragged',               // payload: { x, y }
    VISIBILITY: 'runtime.visibility',         // payload: { visible: true|false }
    PET_SWITCH: 'runtime.pet-switch'          // payload: { id }
  };

  // 动画优先级（数值越大越能打断别人）
  const PRIORITY = {
    destroy: 100,     // 隐私模式、强制暂停、销毁
    interaction: 90,  // 用户主动互动（摸头、拖动）
    keyboard: 80,     // 键盘输入（打字）
    mouse: 60,        // 鼠标互动（跟随、滚轮）
    auto: 40,         // 自动行为（舔毛等）
    sleep: 30,        // 睡眠
    idle: 10          // 待机装饰动画（歪头、抖耳）
  };

  // 按键名 -> 分类（隐私模式下主进程只发分类，不发键名）
  function keyCategory(name) {
    const k = String(name || '');
    if (/^[a-z]$/.test(k)) return 'letter';
    if (/^[0-9]$/.test(k)) return 'digit';
    return 'special';
  }

  // 标准化事件结构：{ type, timestamp, source, payload }
  function makeEvent(type, payload, source) {
    return {
      type,
      timestamp: Date.now(),
      source: source || 'platform',
      payload: payload || {}
    };
  }

  return { TYPE, PRIORITY, keyCategory, makeEvent };
});
