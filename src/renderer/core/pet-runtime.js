/* 毛茸茸 v0.3 — Pet Runtime
   所有宠物的统一运行入口：生命周期（unloaded/loading/ready/running/paused/
   stopping/unloaded）、标准事件分发、动画调度接管。
   状态切换有校验，防止重复 start/stop 造成资源泄漏。 */
(function (window) {
  const VALID_STATES = ['unloaded', 'loading', 'ready', 'running', 'paused', 'stopping', 'error'];

  class PetRuntime {
    constructor() {
      this.state = 'unloaded';
      this.manifest = null;
      this.adapter = null;
      this.scheduler = null;
      this.subs = [];          // 事件总线取消订阅函数（stop/destroy 时统一清）
      this.stateListeners = new Set();
    }

    onStateChange(fn) { this.stateListeners.add(fn); return () => this.stateListeners.delete(fn); }
    _setState(s) {
      if (!VALID_STATES.includes(s)) throw new Error('未知运行状态: ' + s);
      this.state = s;
      for (const fn of this.stateListeners) { try { fn(s); } catch (_) { /* ignore */ } }
    }

    _check(from, to) {
      if (!from.includes(this.state)) {
        throw new Error(`非法状态切换: ${this.state} -> ${to}（允许：${from.join('/')}）`);
      }
    }

    // 装载宠物：验证 manifest 的 adapter 有内置实现，销毁旧适配器再初始化新的。
    // 标准事件由 PetHost 直接调 dispatch()（v0.3 只有一只活动宠物，不需要总线中转）。
    // context：宿主传入的额外对象（host/settings/api），原样透传给 adapter.initialize
    async load(manifest, adapter, { scheduler, context } = {}) {
      if (manifest && manifest.runtime && manifest.runtime.adapter !== adapter.id) {
        throw new Error(`adapter 不匹配: manifest=${manifest.runtime.adapter} adapter=${adapter.id}`);
      }
      if (this.state !== 'unloaded') await this.destroy();
      this._setState('loading');
      this.manifest = manifest || null;
      this.adapter = adapter;
      this.scheduler = scheduler || null;
      try {
        await adapter.initialize({ manifest, runtime: this, ...(context || {}) });
        this._setState('ready');
      } catch (e) {
        console.error('[runtime] 宠物装载失败:', e);
        // v0.6 修复（P2-1）：initialize 中途失败时主动销毁这只 adapter，
        // 别把它的定时器/监听器留到下一次切换；Runtime 回到 unloaded，可以直接重装。
        // （以前只标 error 留着引用，首装失败时没有「上一只宠物」可回滚，会一直拖到下次切换）
        try {
          if (this.adapter && typeof this.adapter.destroy === 'function') await this.adapter.destroy();
        } catch (e2) {
          console.error('[runtime] 失败清理时 adapter.destroy 又失败:', e2);
        }
        this.adapter = null;
        this.scheduler = null;
        this.manifest = null;
        this._setState('unloaded');
        throw e;
      }
    }

    start() {
      this._check(['ready', 'paused'], 'running');
      if (this.scheduler) this.scheduler.start();
      if (this.adapter && this.adapter.resume) this.adapter.resume();
      this._setState('running');
    }

    // 暂停：保留运行上下文（定时器继续排着，动画循环停掉）
    pause() {
      this._check(['running'], 'paused');
      if (this.scheduler) this.scheduler.stop();
      if (this.adapter && this.adapter.pause) this.adapter.pause();
      this._setState('paused');
    }

    dispatch(event) {
      // P1-2：普通互动事件只在 running 状态分发。paused 期间宠物动画循环已停，
      // 继续分发会让定时器/状态在后台堆积（如打字持续按下、入睡计时被反复打断），
      // resume 后可能一口气涌出来。窗口可见性等 runtime 事件由 PetHost 单独处理，不经这里。
      if (this.state !== 'running') return;
      if (!this.adapter || !this.adapter.handleEvent) return;
      try { this.adapter.handleEvent(event); }
      catch (e) { console.error('[runtime] 事件处理失败:', event.type, e); }
    }

    async stop() {
      if (this.state === 'unloaded' || this.state === 'stopping') return;
      this._setState('stopping');
      if (this.scheduler) this.scheduler.stop();
      for (const un of this.subs) { try { un(); } catch (_) { /* ignore */ } }
      this.subs = [];
      if (this.adapter && this.adapter.destroy) {
        try { await this.adapter.destroy(); } catch (e) { console.error('[runtime] adapter.destroy 失败:', e); }
      }
      this.adapter = null;
      this._setState('unloaded');
    }

    async destroy() { await this.stop(); }
  }

  window.MRRPetRuntime = PetRuntime;
})(window);
