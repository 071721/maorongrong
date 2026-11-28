/* 毛茸茸 v0.3 — 渲染端事件总线
   on() 返回取消订阅函数；宠物卸载/切换时由 PetRuntime 统一清理，避免旧宠物
   继续收事件、一个事件触发多次动画。 */
(function (window) {
  class EventBus {
    constructor() {
      this.listeners = new Map();
    }
    on(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type).add(fn);
      return () => this.listeners.get(type).delete(fn);
    }
    emit(event) {
      const set = this.listeners.get(event.type);
      if (!set) return;
      for (const fn of set) {
        try { fn(event); } catch (e) { console.error('[renderer-bus]', event.type, e); }
      }
    }
    clear() { this.listeners.clear(); }
  }
  window.MRREventBus = EventBus;
})(window);
