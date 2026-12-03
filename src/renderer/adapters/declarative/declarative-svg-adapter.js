/* 毛茸茸 v0.6.0 Batch 5 — 声明式 SVG 适配器
   把 Batch 2–4 的三件套（清洗+场景、动画引擎、行为引擎）接成一个标准 Adapter：
   主进程下发 SVG 文本 / 动画定义 / 行为状态机，这里负责清洗、挂载、驱动和销毁。

   刻意不做：不读文件（全部随 PET_LOAD 下发）、不碰 IPC、不订阅全局事件
   （事件由 PetHost 照旧 dispatch 进来）、不做多宠物同屏。 */
(function (window) {
  const HOST = window;

  function partsOf(doc) {
    return doc && doc.animations ? Object.keys(doc.animations) : [];
  }

  class DeclarativeSvgAdapter {
    static id = 'declarative-svg';

    // 没有静态容器：由适配器自己造一块，PetHost 会在装配前调用
    static createContainer() {
      const el = document.createElement('div');
      el.className = 'pet-stage pet-stage-declarative';
      el.dataset.dynamic = '1';
      document.body.appendChild(el);
      return el;
    }

    constructor() {
      this.id = DeclarativeSvgAdapter.id;
      this.manifest = null;
      this.container = null;
      this.scene = null;
      this.anim = null;
      this.behavior = null;
      this.warnings = [];
      this._destroyed = false;
    }

    _warn(m) {
      this.warnings.push(String(m));
      console.warn('[declarative]', m);
    }

    // ctx: { manifest, container, appearance, animations, behaviorTree, host, behaviors }
    async initialize(ctx) {
      const c = ctx || {};
      this.manifest = c.manifest || null;

      const appearance = c.appearance;
      if (!appearance || appearance.ok !== true || typeof appearance.text !== 'string') {
        throw new Error('缺少外观 SVG（' + ((appearance && appearance.error) || '未随 PET_LOAD 下发') + '）');
      }
      const R = HOST.MRRSvg;
      if (!R || typeof R.sanitize !== 'function' || typeof R.SvgScene !== 'function') {
        throw new Error('SVG 渲染模块未加载');
      }

      // 1. 清洗：不通过就直接失败，交给 PetHost 回滚
      const san = R.sanitize(appearance.text, { viewBox: appearance.viewBox });
      if (!san.ok) throw new Error('SVG 未通过清洗：' + san.error);
      (san.warnings || []).forEach((w) => this._warn(w));

      // 2. 场景
      const container = c.container || DeclarativeSvgAdapter.createContainer();
      this.container = container;
      this.scene = new R.SvgScene(container, san);

      // 3. 动画
      this.anim = new HOST.MRRAnim.AnimationEngine(this.scene, { onWarn: (m) => this._warn(m) });
      const anims = c.animations;
      if (anims && anims.ok && anims.doc) {
        const r = this.anim.load(anims.doc);
        if (!r.ok) this._warn('动画定义未通过：' + r.error);
        if (!r.names.length) this._warn('没有可用的动画，宠物将静止显示');
      } else if (anims && anims.ok === false) {
        this._warn('动画未随 PET_LOAD 下发：' + anims.error);
      }

      // 4. 行为
      this.behavior = new HOST.MRRBehaviorEngine.BehaviorEngine(this.anim, { onWarn: (m) => this._warn(m) });
      let started = false;
      const tree = c.behaviorTree;
      if (tree && tree.ok && tree.doc) {
        const evt = HOST.MRREvents && HOST.MRREvents.TYPE
          ? Object.keys(HOST.MRREvents.TYPE).map((k) => HOST.MRREvents.TYPE[k]) : null;
        const r = this.behavior.load(tree.doc, { animations: this.anim.getState().names, eventTypes: evt });
        if (r.ok) started = this.behavior.start();
        else this._warn('行为定义未通过：' + r.error);
      } else if (tree && tree.ok === false) {
        this._warn('行为未随 PET_LOAD 下发：' + tree.error);
      }

      // 5. 没有可用行为时兜底：有 idle 就一直播 idle，否则极缓地呼吸一下
      if (!started) this._fallback();
      return true;
    }

    _fallback() {
      const names = this.anim.getState().names;
      if (names.indexOf('idle') >= 0) { this.anim.play('idle'); return; }
      // 没有行为定义但有动画：挑一个能循环的顶着，总比整只不动强
      if (names.length) { this.anim.play(names[0]); return; }
      const D = HOST.MRRDeclDefaults;
      const idle = D && typeof D.fallbackIdle === 'function' ? D.fallbackIdle(this.scene.partNames()) : null;
      if (!idle) return;
      const r = this.anim.load({ version: 1, animations: { idle } });
      if (r.ok) this.anim.play('idle');
    }

    // 帧循环：先让行为跑（可能切换动画），再让动画按新状态出值
    update(dt, now) {
      if (this._destroyed) return;
      if (this.behavior) this.behavior.update(dt, now);
      if (this.anim) this.anim.update(dt, now);
    }

    handleEvent(event) {
      if (this._destroyed || !this.behavior) return false;
      return this.behavior.handleEvent(event);
    }

    // 设置变化：声明式宠物不接花色/纹理，只响应整体透明度
    onSettingsChanged() { /* 外观全部来自包内 SVG，设置页的花色项对它无意义 */ }

    // 演示 / AnimationSource 用：直接播一个动画；stop 后回到行为初始状态
    play(name, opts) {
      if (this._destroyed || !this.anim) return false;
      return this.anim.play(name, opts);
    }

    stop(name) {
      if (this._destroyed || !this.anim) return false;
      if (name) return this.anim.stop(name);
      this.anim.stop();
      if (this.behavior) this.behavior.start();
      return true;
    }

    getState() {
      return {
        id: this.id,
        destroyed: this._destroyed,
        parts: this.scene ? this.scene.partNames() : [],
        anim: this.anim ? this.anim.getState() : null,
        behavior: this.behavior ? this.behavior.getState() : null,
        warnings: this.warnings.slice()
      };
    }

    async destroy() {
      if (this._destroyed) return true;
      this._destroyed = true;
      try { if (this.behavior) this.behavior.destroy(); } catch (_) { /* 尽力清理 */ }
      try { if (this.anim) this.anim.destroy(); } catch (_) { /* 同上 */ }
      try { if (this.scene) this.scene.destroy(); } catch (_) { /* 同上 */ }
      this.behavior = null;
      this.anim = null;
      this.scene = null;
      // 自建的动态容器要一起摘掉，静态容器留给 DOM
      const el = this.container;
      if (el && el.dataset && el.dataset.dynamic === '1' && el.parentNode) {
        try { el.parentNode.removeChild(el); } catch (_) { /* 已被别处移除 */ }
      }
      this.container = null;
      return true;
    }
  }

  window.MRRAdapters = window.MRRAdapters || {};
  window.MRRAdapters[DeclarativeSvgAdapter.id] = DeclarativeSvgAdapter;
  window.MRRDeclarativeAdapter = DeclarativeSvgAdapter;
  if (typeof module !== 'undefined' && module.exports) module.exports = { DeclarativeSvgAdapter, partsOf };
})(typeof window !== 'undefined' ? window : globalThis);
