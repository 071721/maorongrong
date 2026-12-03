/* 毛茸茸 v0.6.0 Batch 2 — SVG 场景
   负责：把清洗后的 SVG 挂进一个独立舞台、按 data-part 建索引、提供部位变换接口、
         销毁时把 DOM 和引用一起清干净。
   刻意不做：不做事件绑定、不做动画推进、不碰 PetHost。那些是 Batch 3/5 的事。
   容器可以是外部给的（Batch 5 由 PetHost 的容器管理器提供），也可以自己建一个
   隐藏的 .pet-stage —— 后者只在测试和后续接入时用，不参与现有宠物的显隐逻辑。 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRRSvg = Object.assign(root.MRRSvg || {}, api);
})(typeof window !== 'undefined' ? window : globalThis, (root) => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  // 浏览器里靠 script 顺序（transform-controller 先加载）挂到 window.MRRSvg；
  // node/测试环境走 require。两条路都在用到时才解析，避免加载顺序把工厂直接炸掉。
  function getTC() {
    if (root && root.MRRSvg && root.MRRSvg.TransformController) return root.MRRSvg.TransformController;
    return require('./transform-controller').TransformController;
  }

  class SvgScene {
    // container：可选，外部提供的舞台元素；不传就建一个 div.pet-stage
    constructor(container, sanitized) {
      if (!sanitized || !sanitized.ok || !sanitized.root) {
        throw new Error('SvgScene 需要 sanitize() 成功的结果');
      }
      const TransformController = getTC();
      this.sanitized = sanitized;
      this.parts = {};        // data-part -> TransformController
      this.pivots = {};       // data-part -> {x,y}
      this._destroyed = false;

      let host = container || null;
      // 舞台是不是自己建的：决定 destroy 时能不能把它一起摘掉。
      // 外部传进来的容器（Batch 5 的 PetHost 容器管理器）只清里面的 SVG，不动容器本身。
      this._ownStage = !host;
      if (!host) {
        host = document.createElement('div');
        host.className = 'pet-stage';
        if (document.body) document.body.appendChild(host);
      }
      this.el = host;
      this.root = sanitized.root;

      // 根节点铺满舞台：和现有宠物画布一致（.pet-stage 是 absolute inset:0）
      this.root.setAttribute('width', '100%');
      this.root.setAttribute('height', '100%');
      if (!this.root.getAttribute('viewBox') && sanitized.viewBox) {
        this.root.setAttribute('viewBox', sanitized.viewBox);
      }
      this.root.setAttribute('preserveAspectRatio', 'xMidYMax meet');
      this.el.appendChild(this.root);

      Object.keys(sanitized.parts || {}).forEach((name) => {
        const node = sanitized.parts[name];
        const ctrl = new TransformController(node, null);
        this.parts[name] = ctrl;
      });
    }

    hasPart(name) { return !!(name && this.parts[name]); }

    // 动画配置里给的锚点（Batch 3 从 animations.json 读）；不传就沿用上次/0,0
    setPivot(name, pivot) {
      const ctrl = this.parts[name];
      if (!ctrl) return false;
      if (pivot && Number.isFinite(Number(pivot.x)) && Number.isFinite(Number(pivot.y))) {
        ctrl.pivot = { x: Number(pivot.x), y: Number(pivot.y) };
        this.pivots[name] = { x: Number(pivot.x), y: Number(pivot.y) };
      }
      return true;
    }

    // 提交一组动画数值：{translateX,translateY,rotate,scaleX,scaleY,opacity}
    setPart(name, patch) {
      const ctrl = this.parts[name];
      if (!ctrl) return false;
      ctrl.set(patch);
      return true;
    }

    resetPart(name) {
      const ctrl = this.parts[name];
      if (!ctrl) return false;
      ctrl.reset();
      return true;
    }

    resetAll() {
      Object.keys(this.parts).forEach((k) => this.parts[k].reset());
    }

    partNames() { return Object.keys(this.parts); }

    getState() {
      const out = {};
      Object.keys(this.parts).forEach((k) => { out[k] = this.parts[k].get(); });
      return {
        destroyed: this._destroyed,
        viewBox: this.root && this.root.getAttribute ? this.root.getAttribute('viewBox') : null,
        parts: this.partNames(),
        transforms: out,
        stats: this.sanitized && this.sanitized.stats ? this.sanitized.stats : null
      };
    }

    // 幂等：重复 destroy 不会再动 DOM，也不会抛
    destroy() {
      if (this._destroyed) return true;
      this._destroyed = true;
      Object.keys(this.parts).forEach((k) => {
        try { this.parts[k].destroy(); } catch (_) { /* ignore */ }
      });
      this.parts = {};
      this.pivots = {};
      try { if (this.root && this.root.parentNode) this.root.parentNode.removeChild(this.root); }
      catch (_) { /* ignore */ }
      // 自己建的舞台才一起摘掉；外部容器留给调用方（PetHost）自己管理显隐
      if (this._ownStage && this.el && this.el.parentNode) {
        try { this.el.parentNode.removeChild(this.el); } catch (_) { /* ignore */ }
      }
      this.root = null;
      this.sanitized = null;
      this.el = null;
      this._ownStage = false;
      return true;
    }
  }

  return { SvgScene, SVG_NS };
});
