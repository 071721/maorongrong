/* 毛茸茸 v0.3 — 主进程事件总线
   操作系统输入（键盘/鼠标/滚轮）在这里转成标准事件再分发；
   监听必须返回取消订阅函数，宠物卸载/退出时统一清理。 */
'use strict';
const { makeEvent } = require('../shared/event-types');

class MainEventBus {
  constructor() {
    this.listeners = new Map();     // type -> Set<fn>
    this.anyListeners = new Set();  // (event) => ... 全类型订阅（事件转发用）
  }
  on(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
    return () => this.listeners.get(type).delete(fn);
  }
  onAny(fn) {
    this.anyListeners.add(fn);
    return () => this.anyListeners.delete(fn);
  }
  emit(type, payload, source) {
    const event = makeEvent(type, payload, source);
    const set = this.listeners.get(type);
    if (set) for (const fn of set) {
      try { fn(event); } catch (e) { console.error('[event-bus]', type, e); }
    }
    for (const fn of this.anyListeners) {
      try { fn(event); } catch (e) { console.error('[event-bus:any]', type, e); }
    }
    return event;
  }
  clear() { this.listeners.clear(); this.anyListeners.clear(); }
}

module.exports = { MainEventBus };
