/* 毛茸茸 v0.6.0 Batch 3 — 声明式动画引擎
   负责：把归一化后的 animations 定义按时间插值，逐帧把数值提交给 SvgScene。
   刻意不做：定时器、rAF、事件、状态机。帧循环由现有 AnimationScheduler 统一驱动
   （游戏降帧、窗口隐藏自动停，全都不用在这里再写一遍），行为由 Batch 4 的
   BehaviorEngine 决定「什么时候 play 谁」。

   接口对齐 core/animation-source.js 的 AnimationSource：load / play / stop / update / getState / destroy，
   Batch 5 的 DeclarativeSvgSource 直接把它包进去就行。

   同一部位被多条正在播的动画同时改时的规则（写死，文档同步）：
     - 一次性（once）永远压过循环（loop / pingpong）；
     - 同类之间后 play 的覆盖先 play 的；
     - 覆盖粒度是「属性」：A 改 rotate、B 改 translateY，两者都生效。 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRRAnim = Object.assign(root.MRRAnim || {}, api);
})(typeof window !== 'undefined' ? window : globalThis, (root) => {
  function getDefaults() {
    if (root && root.MRRDeclDefaults && root.MRRDeclDefaults.TRACK_KEYS) return root.MRRDeclDefaults;
    return require('./defaults');
  }
  function getSchema() {
    if (root && root.MRRAnimSchema && root.MRRAnimSchema.normalize) return root.MRRAnimSchema;
    return require('../../../shared/animation-schema');
  }

  const D = getDefaults();
  const KEYS = D.TRACK_KEYS;

  function ease(name, t) {
    const x = t < 0 ? 0 : t > 1 ? 1 : t;
    switch (name) {
      case 'ease-in': return x * x;
      case 'ease-out': return 1 - (1 - x) * (1 - x);
      case 'ease-in-out': return x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x);
      default: return x;
    }
  }

  function pickFrame(f, keys) {
    const v = {};
    for (const k of keys) v[k] = f[k];
    return v;
  }

  // 在一条轨道上采样：两头外沿用端点帧，中间按后一帧的 easing 插值。
  // 只返回这条轨道「点名」过的属性（schema 归一化时记在 track.keys），
  // 没点名的属性不写，留给别的动画或默认值 —— 这就是属性级覆盖。
  function sampleTrack(track, t) {
    const kfs = track.keyframes;
    const keys = track.keys && track.keys.length ? track.keys : KEYS;
    if (t <= kfs[0].at) return pickFrame(kfs[0], keys);
    const last = kfs[kfs.length - 1];
    if (t >= last.at) return pickFrame(last, keys);
    let i = 0;
    while (i < kfs.length - 2 && kfs[i + 1].at <= t) i += 1;
    const a = kfs[i];
    const b = kfs[i + 1];
    const span = b.at - a.at;
    const p = span <= 0 ? 1 : (t - a.at) / span;
    const e = ease(b.easing, p);
    const v = {};
    for (const k of keys) v[k] = a[k] + (b[k] - a[k]) * e;
    return v;
  }

  function phaseOf(a) {
    const d = a.def.durationMs || 1;
    if (a.loop === 'once') return Math.min(a.elapsed / d, 1);
    if (a.loop === 'pingpong') {
      const x = a.elapsed % (d * 2);
      return x <= d ? x / d : 1 - (x - d) / d;
    }
    return (a.elapsed % d) / d;
  }

  class AnimationEngine {
    // scene：SvgScene（或任何实现 hasPart / setPart / setPivot / resetPart 的对象，测试用假场景）
    constructor(scene, opts) {
      const o = opts || {};
      this.scene = scene || null;
      this.fadeMs = Number.isFinite(Number(o.fadeMs)) ? Math.max(0, Number(o.fadeMs)) : D.FADE_MS;
      this.onDone = typeof o.onDone === 'function' ? o.onDone : null;
      this.onWarn = typeof o.onWarn === 'function' ? o.onWarn : null;
      this.defs = {};
      this.active = [];          // [{ name, def, elapsed, loop }]，顺序 = play 顺序
      this.warnings = [];
      this._trans = null;        // { from:{part:vals}, elapsed }
      this._last = {};           // part -> 上一帧提交的完整数值
      this._animated = new Set();
      this._destroyed = false;
    }

    _warn(m) {
      this.warnings.push(m);
      if (this.onWarn) { try { this.onWarn(m); } catch (_) { /* 回调自己的错不算引擎的 */ } }
    }

    // doc：可以是 animation-schema.normalize() 的结果，也可以是 animations.json 的原始对象/字符串
    load(doc) {
      if (this._destroyed) return { ok: false, error: '引擎已销毁' };
      let anims = null;
      let warnings = [];
      if (doc && doc.ok === true && doc.animations) {
        anims = doc.animations;
        warnings = doc.warnings || [];
      } else {
        const r = getSchema().normalize(doc);
        if (!r.ok) return { ok: false, error: r.error };
        anims = r.animations;
        warnings = r.warnings || [];
      }
      warnings.forEach((w) => this.warnings.push(w));

      const kept = {};
      for (const name of Object.keys(anims)) {
        const def = anims[name];
        const tracks = def.tracks.filter((tr) => {
          if (this.scene && typeof this.scene.hasPart === 'function' && !this.scene.hasPart(tr.part)) {
            this._warn(`动画 ${name} 的轨道 ${tr.part} 在 SVG 里不存在，已忽略`);
            return false;
          }
          if (tr.pivot && this.scene && typeof this.scene.setPivot === 'function') {
            this.scene.setPivot(tr.part, tr.pivot);
          }
          return true;
        });
        if (!tracks.length) { this._warn(`动画 ${name} 没有任何可用轨道，已跳过`); continue; }
        kept[name] = { durationMs: def.durationMs, loop: def.loop || 'loop', tracks };
      }
      this.defs = kept;
      return { ok: true, names: Object.keys(kept), warnings: warnings.concat(this.warnings) };
    }

    play(name, opts) {
      if (this._destroyed) return false;
      const def = this.defs[name];
      if (!def) return false;
      const o = opts || {};
      this.active = this.active.filter((a) => a.name !== name);   // 同名重播 = 从头来
      this.active.push({ name, def, elapsed: 0, loop: o.loop || def.loop || 'loop' });
      this._snapshot();
      return true;
    }

    stop(name) {
      if (!name) {
        this.active = [];
        this._trans = null;
        this._resetAll();
        return true;
      }
      const before = this.active.length;
      this.active = this.active.filter((a) => a.name !== name);
      if (this.active.length === before) return false;
      this._snapshot();
      if (!this.active.length) { this._trans = null; this._resetAll(); }
      return true;
    }

    update(dt) {
      if (this._destroyed || !this.scene) return;
      let ms = Number(dt);
      if (!Number.isFinite(ms)) ms = 16;
      ms = Math.min(D.MAX_FRAME_MS, Math.max(0, ms));

      const finished = [];
      for (const a of this.active) {
        a.elapsed += ms;
        if (a.loop === 'once' && a.elapsed >= a.def.durationMs) finished.push(a.name);
      }
      if (finished.length) {
        this.active = this.active.filter((a) => finished.indexOf(a.name) < 0);
        this._snapshot();       // 从当前姿态过渡回剩余动画 / 默认姿态
        if (this.onDone) {
          for (const n of finished) { try { this.onDone(n); } catch (_) { /* 回调自己负责 */ } }
        }
      }

      const target = this._composite();
      let out = target;
      if (this._trans) {
        this._trans.elapsed += ms;
        const p = this.fadeMs > 0 ? Math.min(1, this._trans.elapsed / this.fadeMs) : 1;
        out = this._blend(this._trans.from, target, p);
        if (p >= 1) this._trans = null;
      }
      this._apply(out);
    }

    getState() {
      return {
        destroyed: this._destroyed,
        names: Object.keys(this.defs),
        playing: this.active.map((a) => a.name),
        parts: Object.keys(this._last),
        fading: !!this._trans
      };
    }

    destroy() {
      if (this._destroyed) return true;
      this.active = [];
      this._trans = null;
      this._resetAll();
      this.defs = {};
      this.scene = null;
      this._destroyed = true;
      return true;
    }

    // ---- 内部 ----
    _resetAll() {
      if (!this.scene) { this._animated.clear(); this._last = {}; return; }
      for (const p of Array.from(this._animated)) {
        try { this.scene.resetPart(p); } catch (_) { /* 场景自己可能已经销毁 */ }
      }
      this._animated.clear();
      this._last = {};
    }

    _snapshot() {
      const from = {};
      for (const p of Object.keys(this._last)) from[p] = Object.assign({}, this._last[p]);
      this._trans = this.fadeMs > 0 && Object.keys(from).length ? { from, elapsed: 0 } : null;
    }

    _composite() {
      const map = {};
      const ordered = this.active.slice().sort(
        (a, b) => (a.loop === 'once' ? 1 : 0) - (b.loop === 'once' ? 1 : 0)
      );
      for (const a of ordered) {
        const t = phaseOf(a);
        for (const tr of a.def.tracks) {
          if (!tr.keyframes.length) continue;
          const v = sampleTrack(tr, t);
          map[tr.part] = Object.assign(map[tr.part] || {}, v);   // 属性级覆盖
        }
      }
      return map;
    }

    _blend(from, target, p) {
      const e = ease('ease-in-out', p);
      const out = {};
      const parts = {};
      Object.keys(from).forEach((k) => { parts[k] = 1; });
      Object.keys(target).forEach((k) => { parts[k] = 1; });
      for (const part of Object.keys(parts)) {
        const a = from[part] || D.TRACK_DEFAULT;
        const b = target[part] || D.TRACK_DEFAULT;
        const v = {};
        for (const k of KEYS) {
          const av = a[k] == null ? D.TRACK_DEFAULT[k] : a[k];
          const bv = b[k] == null ? D.TRACK_DEFAULT[k] : b[k];
          v[k] = av + (bv - av) * e;
        }
        out[part] = v;
      }
      return out;
    }

    _apply(map) {
      if (!this.scene) return;
      const parts = Object.keys(map);
      for (const p of parts) {
        // 提交完整六值：这一帧没被任何动画点名的属性回到默认，
        // 否则上一个动画留下的 rotate/opacity 会粘在节点上。
        const full = Object.assign({}, D.TRACK_DEFAULT, map[p]);
        this._animated.add(p);
        this._last[p] = full;
        try { this.scene.setPart(p, full); } catch (_) { /* 单部位失败不该拖垮整帧 */ }
      }
      for (const p of Array.from(this._animated)) {
        if (parts.indexOf(p) < 0) {
          try { this.scene.resetPart(p); } catch (_) { /* 同上 */ }
          this._animated.delete(p);
          delete this._last[p];
        }
      }
    }
  }

  return { AnimationEngine, sampleTrack, ease };
});
