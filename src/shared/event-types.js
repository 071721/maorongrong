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
    PET_SWITCH: 'runtime.pet-switch',         // payload: { id }
    // v0.4.3 A5：帧率上限变化（别人全屏/游戏时降到 30，回来恢复 0=不限）
    FRAME_RATE: 'runtime.frame-rate',         // payload: { fps: number }（0 表示不限）
    // v0.4.3 A2：前台是密码框 → 宠物闭眼、键帽打码；payload: { on: true|false }
    SECURE: 'runtime.secure',
    // 执行清单第 7 条：设置页「演示一下」用；payload: { kind, end?, token? }
    // runtime.* 不进 capability 门控，任何宠物都能收到；演示不写设置文件。
    DEMO: 'runtime.demo'
  };

  // 动画优先级（数值越大越能打断别人）
  // 执行清单第 8 条：唯一来源是同目录 interrupt-rules.json；读不到才用回退常量。
  const PRIORITY_FALLBACK = {
    destroy: 100,     // 隐私模式、强制暂停、销毁
    interaction: 90,  // 用户主动互动（摸头、拖动）
    keyboard: 80,     // 键盘输入（打字）
    mouse: 60,        // 鼠标互动（跟随、滚轮）
    auto: 40,         // 自动行为（舔毛等）
    sleep: 30,        // 睡眠
    idle: 10          // 待机装饰动画（歪头、抖耳）
  };
  const RULES_FALLBACK = {
    version: 1, priority: PRIORITY_FALLBACK,
    order: ['drag', 'pet', 'typing', 'groom', 'sleep', 'idle'],
    interrupt: { typing: ['groom', 'sleep'], pet: ['groom', 'sleep', 'idle'], drag: ['*'], groom: ['idle'] }
  };

  /* v0.6 修复（P2-6）：规则文件严格校验。
     以前只看「有 priority 对象」就整份接受，于是 {"priority":{},"interrupt":"invalid"}
     这种残废配置也会生效，动画打断判断悄悄退化。现在逐项检查，任何一项不合法
     就整体回退内置 RULES_FALLBACK（不混用半份错误配置）。
     order 目前只是声明式预留：canInterrupt() 只读 priority 与 interrupt，
     顺序由各行为层自己决定，改 order 不会改变打断结果。 */
  const SUPPORTED_RULE_VERSION = 1;
  function validateRules(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    if (obj.version !== SUPPORTED_RULE_VERSION) return null;
    const pr = obj.priority;
    if (!pr || typeof pr !== 'object' || Array.isArray(pr)) return null;
    for (const k of Object.keys(pr)) {
      if (!Number.isFinite(pr[k])) return null;
    }
    if (!Array.isArray(obj.order) || !obj.order.every((s) => typeof s === 'string')) return null;
    const it = obj.interrupt;
    if (!it || typeof it !== 'object' || Array.isArray(it)) return null;
    for (const k of Object.keys(it)) {
      const list = it[k];
      if (!Array.isArray(list) || !list.every((s) => typeof s === 'string')) return null;
    }
    return obj;
  }

  // 规则加载：Node 侧同步 require JSON；渲染层 file:// 用同步 XHR（Electron 允许），
  // 失败一律回退内置常量，保证任何环境都能启动。
  function loadRules() {
    try {
      if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
        return validateRules(require('./interrupt-rules.json')) || RULES_FALLBACK;
      }
      if (typeof XMLHttpRequest !== 'undefined') {
        const x = new XMLHttpRequest();
        x.open('GET', 'src/shared/interrupt-rules.json', false);  // 同步，顺序敏感
        x.send(null);
        if (x.status === 0 || x.status === 200) {
          const ok = validateRules(JSON.parse(x.responseText));
          if (ok) return ok;
        }
      }
    } catch (_) { /* 走回退 */ }
    return RULES_FALLBACK;
  }
  const RULES = loadRules();
  const PRIORITY = Object.assign({}, PRIORITY_FALLBACK, RULES.priority || {});
  const RULES_VALID = typeof validateRules === 'function' && !!validateRules(RULES);

  // 打断判定：数据来源化后，行为层统一调用这个函数，不再硬编码 if 链。
  function canInterrupt(actor, target) {
    const table = RULES.interrupt || {};
    const list = table[actor];
    if (!Array.isArray(list)) return false;
    if (list.includes('*')) return true;
    if (list.includes(target)) return true;
    // 兜底：高优先级可打断低优先级
    return (PRIORITY[actor] || 0) > (PRIORITY[target] || 0);
  }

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

  return { TYPE, PRIORITY, PRIORITY_FALLBACK, RULES, RULES_VALID, validateRules, canInterrupt,
    keyCategory, makeEvent, stripKeyDetail, capabilityFor };
});
