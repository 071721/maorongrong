/* 毛茸茸 v0.3 — Animation Scheduler
   统一的 requestAnimationFrame 调度器：窗口隐藏/页面不可见时停掉循环，
   恢复可见自动续上；帧间隔夹在 120ms 内防止切回来时猛跳。 */
(function (window) {
  class AnimationScheduler {
    constructor(updateFn) {
      this.updateFn = updateFn || (() => {});
      this.running = false;
      this.rafId = 0;
      this.last = 0;
      this.pageVisible = true;       // 主进程 visibility 事件
      // v0.4.3 A5：帧率上限（0 = 不限）。别人全屏/打游戏时降到 30 省电。
      // 只跳过 update，不取消 rAF——这样回游戏时立刻恢复，不用重建循环。
      this.fpsLimit = 0;
    }
    setFpsLimit(fps) {
      const n = Number(fps);
      this.fpsLimit = Number.isFinite(n) && n > 0 ? Math.max(5, Math.min(240, n)) : 0;
    }
    setVisible(v) {
      this.pageVisible = !!v;
      this.sync();
    }
    sync() {
      const should = this.running && this.pageVisible && document.visibilityState !== 'hidden';
      if (should && !this.rafId) {
        this.last = performance.now();
        this.rafId = requestAnimationFrame(this._tick.bind(this));
      } else if (!should && this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    }
    _tick(now) {
      if (!this.running || !this.rafId) { this.rafId = 0; return; }
      this.rafId = 0;
      // 帧率上限：还没到下一帧时间就只排队不更新；dt 在真正更新时才结算，
      // 所以跳过的帧不会让动画变慢（只是采样更稀）。
      if (this.fpsLimit && now - this.last < 1000 / this.fpsLimit - 1) {
        this.rafId = requestAnimationFrame(this._tick.bind(this));
        return;
      }
      const dt = Math.min(120, Math.max(0, now - this.last));
      this.last = now;
      try { this.updateFn(dt, now); } catch (e) { console.error('[scheduler]', e); }
      if (this.running && !this.rafId) {
        this.rafId = requestAnimationFrame(this._tick.bind(this));
      }
    }
    start() {
      if (this.running) return;
      this.running = true;
      this.sync();
    }
    stop() {
      this.running = false;
      if (this.rafId) { cancelAnimationFrame(this.rafId); this.rafId = 0; }
    }
  }
  window.MRRScheduler = AnimationScheduler;
})(window);
