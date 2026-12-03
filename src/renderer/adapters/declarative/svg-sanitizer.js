/* 毛茸茸 v0.6.0 Batch 2 — SVG 安全清洗
   第三方宠物包里的 SVG 不是"图片"，是能带脚本的 XML，所以不能直接塞进 DOM。
   这里做两件事：
     1) 拒绝式扫描：元素/属性/协议/外部引用/体积/节点数/深度/部位数，任一违规整包拒绝；
     2) 白名单重建：不复用原节点，逐元素按白名单新建，从根上杜绝夹带。
   只允许静态绘图：script / foreignObject / animate（SMIL）/ style / image 一律拒绝。
   UMD：渲染层挂 window.MRRSvg（主进程不用它，理由见 readAppearance 的注释）。 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRRSvg = Object.assign(root.MRRSvg || {}, api);
})(typeof window !== 'undefined' ? window : globalThis, (root) => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const XLINK_NS = 'http://www.w3.org/1999/xlink';
  function getLimits() {
    if (root && root.MRRLimits && root.MRRLimits.LIMITS) return root.MRRLimits.LIMITS;
    // 主进程 require 时没有 window.MRRLimits，按真实相对路径回落到 shared；
    // 渲染层则由 index.html 先挂 declarative-limits.js，走上面的分支。
    return require('../../../shared/declarative-limits').LIMITS;
  }
  const LIMITS = getLimits();

  // 设计文档 §5.3 的白名单。刻意不含 text / tspan：第三方宠物第一版不开放文字，
  // 免得字号、字体、换行在不同机器上表现不一致。
  const ALLOWED_ELEMENTS = new Set([
    'svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'polygon', 'polyline', 'line',
    'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'use'
  ]);

  const ALLOWED_ATTRS = new Set([
    // 命名空间声明（解析器自己也会补，重建时跳过不抄）
    'xmlns', 'xmlns:xlink',
    // 结构 / 标记
    'id', 'data-part', 'viewBox', 'preserveAspectRatio', 'transform', 'clip-path',
    // 绘制
    'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray',
    'opacity', 'fill-opacity', 'stroke-opacity',
    // 几何
    'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height',
    'x1', 'y1', 'x2', 'y2', 'points',
    // 渐变 / 内部引用
    'offset', 'stop-color', 'stop-opacity', 'gradientUnits', 'xlink:href', 'href'
  ]);

  function byteLength(text) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
    if (typeof Buffer !== 'undefined') return Buffer.byteLength(text, 'utf8');
    return text.length * 2;
  }

  function fail(error) { return { ok: false, error }; }

  // 属性值统一体检：协议、外部 URL、url() 引用
  function badValue(name, val) {
    const v = String(val);
    // xmlns 是唯一的例外：它的值本来就是命名空间 URL，只认标准那两个
    if (name === 'xmlns' || name === 'xmlns:xlink') {
      return v === SVG_NS || v === XLINK_NS ? null : `属性 ${name} 的命名空间不允许`;
    }
    if (/(javascript|vbscript|data)\s*:/i.test(v)) return `属性 ${name} 含不允许的协议`;
    // url() 先查：这样外部引用报的是更具体的「url() 不是内部引用」，而不是笼统的外部 URL
    const m = v.match(/url\(\s*([^)]*)\)/gi);
    if (m) {
      for (const one of m) {
        const inner = one.replace(/^url\(\s*/i, '').replace(/\s*\)$/, '').replace(/^['"]|['"]$/g, '');
        if (!/^#[A-Za-z_][\w:.-]*$/.test(inner)) return `属性 ${name} 的 url() 不是内部引用`;
      }
    }
    if (/:\/\//.test(v)) return `属性 ${name} 含外部 URL`;
    if (name === 'href' || name === 'xlink:href') {
      if (!/^#[A-Za-z_][\w:.-]*$/.test(v)) return 'use 只能引用当前 SVG 内部的 id';
    }
    return null;
  }

  function sanitize(text, opts) {
    const o = opts || {};
    if (typeof text !== 'string' || !text.trim()) return fail('SVG 内容为空');
    const bytes = byteLength(text);
    if (bytes > LIMITS.svgBytes) {
      return fail(`SVG 超过 ${Math.round(LIMITS.svgBytes / 1024)} KB 上限（${bytes} 字节）`);
    }
    if (typeof DOMParser === 'undefined') return fail('当前环境没有 DOMParser，无法清洗 SVG');

    let doc;
    try { doc = new DOMParser().parseFromString(text, 'image/svg+xml'); }
    catch (e) { return fail('SVG 解析失败：' + (e && e.message ? e.message : e)); }
    if (doc.getElementsByTagName('parsererror').length) return fail('SVG 不是合法 XML');

    const src = doc.documentElement;
    if (!src || src.localName !== 'svg') return fail('根元素必须是 svg');

    // ---- 第一遍：拒绝式扫描，发现任何违规就整包拒绝 ----
    let nodes = 0, parts = 0, reason = null;
    (function scan(el, depth) {
      if (reason) return;
      if (depth > LIMITS.depth) { reason = `SVG 嵌套超过 ${LIMITS.depth} 层`; return; }
      nodes += 1;
      if (nodes > LIMITS.svgNodes) { reason = `SVG 节点数超过 ${LIMITS.svgNodes}`; return; }
      const tag = el.localName;
      if (!ALLOWED_ELEMENTS.has(tag)) { reason = `不允许的 SVG 元素：${tag}`; return; }
      const attrs = Array.from(el.attributes || []);
      for (const a of attrs) {
        const name = a.name;
        const lower = String(name).toLowerCase();
        if (lower.indexOf('on') === 0) { reason = `不允许的事件属性：${name}`; return; }
        if (!ALLOWED_ATTRS.has(name)) { reason = `不允许的 SVG 属性：${name}`; return; }
        const bad = badValue(name, a.value);
        if (bad) { reason = bad; return; }
      }
      if (tag === 'path') {
        const d = el.getAttribute('d') || '';
        if (d.length > LIMITS.pathDataLength) {
          reason = `path 的 d 超过 ${Math.round(LIMITS.pathDataLength / 1024)} KB`;
          return;
        }
      }
      if (el.getAttribute('data-part')) {
        parts += 1;
        if (parts > LIMITS.parts) { reason = `部位数量超过 ${LIMITS.parts}`; return; }
      }
      for (const c of Array.from(el.children || [])) scan(c, depth + 1);
    })(src, 1);
    if (reason) return fail(reason);

    // ---- 第二遍：白名单重建（不复用原节点）----
    function rebuild(spec) {
      const el = document.createElementNS(SVG_NS, spec.localName);
      for (const a of Array.from(spec.attributes || [])) {
        if (a.name === 'xmlns' || a.name === 'xmlns:xlink') continue;   // 解析器自带，不必抄
        if (a.name === 'xlink:href') el.setAttributeNS(XLINK_NS, 'xlink:href', a.value);
        else el.setAttribute(a.name, a.value);
      }
      for (const c of Array.from(spec.children || [])) {
        if (c.localName) el.appendChild(rebuild(c));   // 只重建元素节点，文本节点一律丢弃
      }
      return el;
    }

    const rootEl = rebuild(src);
    const viewBox = src.getAttribute('viewBox') || o.viewBox || null;
    if (viewBox && !rootEl.getAttribute('viewBox')) rootEl.setAttribute('viewBox', viewBox);

    const partsMap = {};
    const found = rootEl.querySelectorAll('[data-part]');
    for (let i = 0; i < found.length; i += 1) {
      const name = found[i].getAttribute('data-part');
      if (name && !partsMap[name]) partsMap[name] = found[i];
    }

    return {
      ok: true,
      root: rootEl,
      parts: partsMap,
      viewBox,
      stats: { nodes, parts, bytes }
    };
  }

  // 给安装期/主进程用的粗筛：不解 XML，只挡最明显的坏东西。
  // 真正的防线是上面的白名单重建（渲染层），这里只是让坏包在安装阶段就被拦下。
  function precheck(text) {
    if (typeof text !== 'string' || !text.trim()) return fail('SVG 内容为空');
    const bytes = byteLength(text);
    if (bytes > LIMITS.svgBytes) return fail(`SVG 超过 ${Math.round(LIMITS.svgBytes / 1024)} KB 上限`);
    // 先把 xmlns 声明摘掉再扫 URL —— 否则标准命名空间本身就会被当成外部 URL
    const text2 = text
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/xmlns(:\w+)?\s*=\s*("[^"]*"|'[^']*')/gi, '');
    const rules = [
      [/<\s*script/i, '含 script'],
      [/<\s*foreignObject/i, '含 foreignObject'],
      [/<\s*(animate|animateTransform|animateMotion|set)\b/i, '含 SMIL 动画元素'],
      [/<\s*(style|image|iframe)\b/i, '含不允许的元素'],
      [/\son[a-z]+\s*=/i, '含事件属性'],
      [/(javascript|vbscript|data)\s*:/i, '含不允许的协议'],
      [/:\/\//, '含外部 URL'],
      [/url\(\s*['"]?(?!#)/i, '含外部 url() 引用']
    ];
    for (const [re, msg] of rules) if (re.test(text2)) return fail('SVG ' + msg);
    return { ok: true, bytes };
  }

  return { SVG_NS, XLINK_NS, LIMITS, ALLOWED_ELEMENTS, ALLOWED_ATTRS, sanitize, precheck, byteLength };
});
