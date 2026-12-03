/* 毛茸茸 v0.6.0 Batch 2 — 部位变换
   一只宠物的多个动画可能同时想改同一个部位；如果各自直接写 transform，
   后写的会把先写的整个盖掉。这里把「每个部位当前的一套变换」收成一个对象，
   由它统一拼成一条 transform 字符串，动画引擎只提交数值（Batch 3 接）。
   支持的属性就是设计文档 §6.3 那一组：平移 / 旋转 / 缩放 / 透明度。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRRSvg = Object.assign(root.MRRSvg || {}, api);
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const KEYS = ['translateX', 'translateY', 'rotate', 'scaleX', 'scaleY'];

  function num(v, dflt) {
    const n = Number(v);
    return Number.isFinite(n) ? n : dflt;
  }

  class TransformController {
    // node：SVG 节点；pivot：{x,y} 旋转锚点（缺省用 0,0）
    constructor(node, pivot) {
      this.node = node || null;
      this.pivot = { x: num(pivot && pivot.x, 0), y: num(pivot && pivot.y, 0) };
      this.reset();
    }

    reset() {
      this.state = { translateX: 0, translateY: 0, rotate: 0, scaleX: 1, scaleY: 1, opacity: 1 };
      this.apply();
      return this;
    }

    // 只覆盖传进来的键，其余保持原值
    set(patch) {
      const p = patch || {};
      for (const k of KEYS) if (p[k] != null) this.state[k] = num(p[k], this.state[k]);
      if (p.opacity != null) this.state.opacity = Math.max(0, Math.min(1, num(p.opacity, 1)));
      this.apply();
      return this;
    }

    get() { return Object.assign({}, this.state); }

    toTransform() {
      const s = this.state;
      const parts = [];
      if (s.translateX || s.translateY) parts.push(`translate(${s.translateX} ${s.translateY})`);
      if (s.rotate) parts.push(`rotate(${s.rotate} ${this.pivot.x} ${this.pivot.y})`);
      if (s.scaleX !== 1 || s.scaleY !== 1) parts.push(`scale(${s.scaleX} ${s.scaleY})`);
      return parts.join(' ');
    }

    apply() {
      if (!this.node || typeof this.node.setAttribute !== 'function') return;
      const t = this.toTransform();
      if (t) this.node.setAttribute('transform', t);
      else this.node.removeAttribute('transform');
      if (this.state.opacity < 1) this.node.setAttribute('opacity', String(this.state.opacity));
      else this.node.removeAttribute('opacity');
    }

    destroy() { this.node = null; this.state = null; }
  }

  return { TransformController };
});
