/* 毛茸茸 v0.6.0 Batch 4 — 声明式行为引擎
   负责：吃标准事件（event-types.js 那套），按 behaviors.json 的状态机决定播哪个动画。
   刻意不做：不直接写 DOM、不管定时器、不自己起帧循环 —— update(dt) 跟动画引擎一样
   由 AnimationScheduler 驱动，事件由 PetHost 转进来（Batch 5 接）。

   和 native 适配器的关系：内置宠物继续走 adapter.handleEvent，不经过这里；
   这里只服务 runtime.adapter === 'declarative-svg' 的包。 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRRBehaviorEngine = Object.assign(root.MRRBehaviorEngine || {}, api);
})(typeof window !== 'undefined' ? window : globalThis, (root) => {
  function getSchema() {
    if (root && root.MRRBehaviorSchema && root.MRRBehaviorSchema.normalize) return root.MRRBehaviorSchema;
    return require('../../../shared/behavior-schema');
  }

  const MAX_FRAME_MS = 200;

  function matchPayload(match, payload) {
    const keys = match ? Object.keys(match) : [];
    for (const k of keys) {
      if (payload[k] === undefined || payload[k] === null) return false;
      if (String(payload[k]) !== String(match[k])) return false;
    }
    return true;
  }

  class BehaviorEngine {
    // anim：AnimationEngine（测试可传假对象：play / stop / getState）
    constructor(anim, opts) {
      const o = opts || {};
      this.anim = anim || null;
      this.rng = typeof o.rng === 'function' ? o.rng : Math.random;
      this.onStateChange = typeof o.onStateChange === 'function' ? o.onStateChange : null;
      this.onWarn = typeof o.onWarn === 'function' ? o.onWarn : null;

      this.initial = null;
      this.states = {};
      this.transitions = [];
      this.warnings = [];

      this.state = null;
      this.stateElapsed = 0;
      this.clock = 0;
      this._cooldowns = [];
      this._timeoutMs = Infinity;
      this._pendingNext = null;
      this._played = false;
      this._destroyed = false;
    }

    _warn(m) {
      this.warnings.push(m);
      if (this.onWarn) { try { this.onWarn(m); } catch (_) { /* 回调自己的错不算引擎的 */ } }
    }

    // doc：raw 对象/字符串，或 behavior-schema.normalize() 的结果
    // opts.animations / opts.eventTypes 只影响 warning，不影响可用性
    load(doc, opts) {
      if (this._destroyed) return { ok: false, error: '引擎已销毁' };
      let r = doc;
      if (!(doc && doc.ok === true && doc.states)) r = getSchema().normalize(doc, opts);
      if (!r.ok) return { ok: false, error: r.error };

      (r.warnings || []).forEach((w) => this.warnings.push(w));
      this.initial = r.initial;
      this.states = r.states;
      this.transitions = r.transitions;
      this._cooldowns = this.transitions.map(() => -Infinity);
      if (this.state && !this.states[this.state]) this.state = null;
      return {
        ok: true,
        initial: this.initial,
        states: Object.keys(this.states),
        transitions: this.transitions.length,
        warnings: this.warnings
      };
    }

    // 进入初始状态（或指定状态）；重复 start 等于重进
    start(name) {
      if (this._destroyed) return false;
      const target = name && this.states[name] ? name : this.initial;
      if (!target || !this.states[target]) return false;
      this._enter(target);
      return true;
    }

    // 返回是否发生了转移
    handleEvent(evt) {
      if (this._destroyed || !evt) return false;
      const type = evt.type;
      if (typeof type !== 'string' || !type) return false;
      const payload = evt.payload && typeof evt.payload === 'object' ? evt.payload : {};

      let best = null;
      for (let i = 0; i < this.transitions.length; i += 1) {
        const tr = this.transitions[i];
        if (tr.on !== type) continue;
        if (tr.from !== '*' && tr.from !== this.state) continue;
        if (!matchPayload(tr.match, payload)) continue;
        if (this.clock - this._cooldowns[i] < tr.cooldownMs) continue;
        // 精确 from 优先于 *；同类先声明的优先
        if (!best || (best.tr.from === '*' && tr.from !== '*')) best = { tr, i };
        if (best.tr.from !== '*') break;
      }
      if (!best) return false;
      this._cooldowns[best.i] = this.clock;
      this._enter(best.tr.to);
      return true;
    }

    update(dt) {
      if (this._destroyed) return;
      let ms = Number(dt);
      if (!Number.isFinite(ms)) ms = 16;
      ms = Math.min(MAX_FRAME_MS, Math.max(0, ms));
      this.clock += ms;
      this.stateElapsed += ms;

      const st = this.states[this.state];
      // one-shot 状态：动画被引擎摘掉（播完了）就回 next
      if (this._pendingNext && st) {
        const playing = this.anim && this.anim.getState ? (this.anim.getState().playing || []) : [];
        if (this._played && playing.indexOf(st.animation) < 0) {
          const next = this._pendingNext;
          this._pendingNext = null;
          this._enter(next);
          return;
        }
      }
      // 待满 timeout 自动转走
      if (st && st.timeout && this.stateElapsed >= this._timeoutMs) {
        this._enter(st.timeout.to);
      }
    }

    getState() {
      return {
        destroyed: this._destroyed,
        state: this.state,
        elapsed: this.stateElapsed,
        timeoutMs: Number.isFinite(this._timeoutMs) ? this._timeoutMs : null,
        pendingNext: this._pendingNext,
        playing: this.anim && this.anim.getState ? (this.anim.getState().playing || []) : []
      };
    }

    destroy() {
      if (this._destroyed) return true;
      this._destroyed = true;
      this.state = null;
      this.states = {};
      this.transitions = [];
      this._cooldowns = [];
      this._pendingNext = null;
      this.anim = null;
      return true;
    }

    // ---- 内部 ----
    _enter(name) {
      const st = this.states[name];
      if (!st) return false;
      const prev = this.state;
      this.state = name;
      this.stateElapsed = 0;
      this._pendingNext = st.once ? (st.next || null) : null;
      this._played = false;
      this._timeoutMs = st.timeout
        ? st.timeout.min + (st.timeout.max - st.timeout.min) * this.rng()
        : Infinity;

      if (this.anim) {
        try { this.anim.stop(); } catch (_) { /* 动画引擎自己可能已销毁 */ }
        try {
          this._played = this.anim.play(st.animation, { loop: st.once ? 'once' : undefined }) === true;
        } catch (_) {
          this._played = false;
        }
        if (!this._played) this._warn(`状态 ${name} 的动画 ${st.animation} 播不了，已跳过动画`);
      }
      if (this.onStateChange) {
        try { this.onStateChange(name, prev); } catch (_) { /* 回调自己的错不算引擎的 */ }
      }
      return true;
    }
  }

  return { BehaviorEngine, matchPayload };
});
