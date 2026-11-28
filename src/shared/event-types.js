/* 毛茸茸 v0.3 — 标准事件类型与动画优先级（平台级常量，主进程/渲染层共用）
   UMD：主进程 require()，渲染层挂 window.MRREvents */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRREvents = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {

  // 四大类标准事件：keyboard / mouse / pet / runtime（system 空闲事件 v0.3 由睡眠逻辑代管）
  //
  // 【内部事件 vs 通用事件的边界】
  // keyboard.activity 的 payload 带 name（具体按键名），属于【内部事件】：
  //   只允许 id 以 official. 开头的官方内置宠物使用（键帽高亮/弹出按键）。
  // 通用事件只含 hand + keyCategory + state，任何宠物都能拿到。
  // PetHost 在分发前执行这个边界（见 stripKeyDetail）；主进程隐私截断不受影响。
  const TYPE = {
    KEYBOARD_ACTIVITY: 'keyboard.activity',   // payload: { hand, keyCategory, name, state }
    MOUSE_MOVED: 'mouse.moved',               // payload: { x, y, sx, sy, sw, sh }
    MOUSE_BUTTON: 'mouse.button',             // payload: { button: 'left'|'right'|..., state: 'down'|'up' }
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

  // P0-2：剥掉具体按键名，得到通用事件（不复制 payload 之外的字段引用）。
  // 用于非官方宠物：保证第三方实现拿不到用户按了哪个键。
  function stripKeyDetail(event) {
    if (!event || event.type !== TYPE.KEYBOARD_ACTIVITY) return event;
    const payload = Object.assign({}, event.payload);
    delete payload.name;
    return Object.assign({}, event, { payload });
  }

  // 标准事件 -> Manifest capability 的映射（PetHost 分发前按 manifest.capabilities 门控）。
  // runtime.* 是平台生命周期事件，不属于能力申请范围，始终允许。
  function capabilityFor(type) {
    switch (type) {
      case TYPE.KEYBOARD_ACTIVITY: return 'keyboard.activity';
      case TYPE.MOUSE_MOVED: return 'mouse.position';
      case TYPE.MOUSE_BUTTON:
      case TYPE.MOUSE_WHEEL: return 'mouse.interaction';
      case TYPE.PET_CLICKED:
      case TYPE.PET_DRAGGED: return 'mouse.interaction';
      default: return null;
    }
  }

  return { TYPE, PRIORITY, keyCategory, makeEvent, stripKeyDetail, capabilityFor };
});
