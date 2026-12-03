'use strict';
/* 声明式动画格式 v1（主进程 / 渲染层 / 校验工具共用）
   v0.6.0 Batch 3：animations.json 的解析与归一化。
   原则和 behavior-params 一致：结构性错误直接判错（包装不上），
   能修的（多余字段、越界数值、乱序关键帧）一律修好并记 warning。
   归一化之后的形状才是引擎吃的形状：
     { name: { durationMs, loop, tracks: [ { part, pivot?, keyframes: [ { at, easing, translateX… } ] } ] } }
   其中每个关键帧的六个数值已经补齐（缺的按「沿用上一帧，首帧用默认值」填好），
   引擎只做插值，不再做任何推断。 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRRAnimSchema = api;
})(typeof window !== 'undefined' ? window : globalThis, (root) => {
  function getLimits() {
    if (root && root.MRRLimits && root.MRRLimits.LIMITS) return root.MRRLimits.LIMITS;
    return require('./declarative-limits').LIMITS;
  }

  const ANIM_FILE_VERSION = 1;
  const EASINGS = ['linear', 'ease-in', 'ease-out', 'ease-in-out'];
  const LOOPS = ['loop', 'once', 'pingpong'];
  const TRACK_KEYS = ['translateX', 'translateY', 'rotate', 'scaleX', 'scaleY', 'opacity'];
  const TRACK_DEFAULT = { translateX: 0, translateY: 0, rotate: 0, scaleX: 1, scaleY: 1, opacity: 1 };
  const NAME_RE = /^[a-z][a-z0-9-]{0,31}$/;
  const DEFAULTS = { durationMs: 1000, loop: 'loop', easing: 'linear' };
  // 几何量的安全区间：只防「手滑写成 1e9」把画面甩飞，正常动画远到不了这里
  const VALUE_RANGE = {
    translateX: [-10000, 10000],
    translateY: [-10000, 10000],
    rotate: [-36000, 36000],
    scaleX: [0.05, 8],
    scaleY: [0.05, 8],
    opacity: [0, 1]
  };

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function num(v) { const n = Number(v); return Number.isFinite(n) ? n : null; }
  function fail(error) { return { ok: false, error }; }

  // 关键帧值补齐：从前往后沿用，首个关键帧缺失的键用默认值
  function resolveFrames(frames, warn, where) {
    const out = [];
    let carry = Object.assign({}, TRACK_DEFAULT);
    for (const f of frames) {
      const next = {};
      for (const k of TRACK_KEYS) {
        let v = carry[k];
        if (f.values[k] !== undefined) {
          v = f.values[k];
          const r = VALUE_RANGE[k];
          if (v < r[0] || v > r[1]) {
            const c = clamp(v, r[0], r[1]);
            warn(`${where} 的 ${k} 超出安全区间，已夹到 ${c}`);
            v = c;
          }
        }
        next[k] = v;
      }
      carry = next;
      out.push(Object.assign({ at: f.at, easing: f.easing || DEFAULTS.easing }, next));
    }
    return out;
  }

  function normalizeAnimation(name, raw, warn) {
    if (!isObj(raw)) return { error: `动画 ${name} 必须是对象` };

    const durationMs = num(raw.durationMs);
    if (durationMs == null || durationMs < 16 || durationMs > 600000) {
      return { error: `动画 ${name} 的 durationMs 必须在 16–600000 之间` };
    }
    if (!NAME_RE.test(name)) warn(`动画名 ${name} 不符合小写命名规范（仍按声明使用）`);

    let loop = raw.loop === undefined ? DEFAULTS.loop : String(raw.loop);
    if (LOOPS.indexOf(loop) < 0) {
      warn(`动画 ${name} 的 loop 值 ${raw.loop} 不认识，按 ${DEFAULTS.loop} 处理`);
      loop = DEFAULTS.loop;
    }

    if (!Array.isArray(raw.tracks) || !raw.tracks.length) {
      return { error: `动画 ${name} 缺少 tracks` };
    }
    if (raw.tracks.length > getLimits().tracksPerAnimation) {
      return { error: `动画 ${name} 的轨道超过 ${getLimits().tracksPerAnimation} 条上限` };
    }

    const tracks = [];
    raw.tracks.forEach((tr, ti) => {
      const where = `动画 ${name} 第 ${ti + 1} 条轨道`;
      if (!isObj(tr) || typeof tr.part !== 'string' || !tr.part) {
        warn(`${where} 缺少 part，已丢弃`);
        return;
      }
      if (!Array.isArray(tr.keyframes) || !tr.keyframes.length) {
        warn(`${where}（${tr.part}）没有关键帧，已丢弃`);
        return;
      }
      const maxFrames = getLimits().keyframesPerTrack;
      if (tr.keyframes.length > maxFrames) {
        warn(`${where}（${tr.part}）关键帧超过 ${maxFrames} 个，只取前 ${maxFrames} 个`);
      }
      const frames = [];
      const seen = {};
      const used = {};      // 这条轨道「点名」过哪些属性：决定它有权覆盖什么，没点名的属性留给别人
      tr.keyframes.slice(0, maxFrames).forEach((kf, ki) => {
        if (!isObj(kf)) { warn(`${where} 第 ${ki + 1} 个关键帧不是对象，已丢弃`); return; }
        const at = num(kf.at);
        if (at == null || at < 0 || at > 1) {
          warn(`${where} 第 ${ki + 1} 个关键帧的 at 必须在 0–1 之间，已丢弃`);
          return;
        }
        let easing = kf.easing === undefined ? DEFAULTS.easing : String(kf.easing);
        if (EASINGS.indexOf(easing) < 0) {
          warn(`${where} 的 easing ${kf.easing} 不认识，按 ${DEFAULTS.easing} 处理`);
          easing = DEFAULTS.easing;
        }
        const values = {};
        let hasValue = false;
        for (const k of Object.keys(kf)) {
          if (k === 'at' || k === 'easing') continue;
          if (TRACK_KEYS.indexOf(k) < 0) {
            warn(`${where} 的字段 ${k} 不是可动画属性，已忽略`);
            continue;
          }
          const v = num(kf[k]);
          if (v == null) {
            warn(`${where} 的 ${k} 不是数字，已忽略`);
            continue;
          }
          values[k] = v;
          used[k] = true;
          hasValue = true;
        }
        if (!hasValue) { warn(`${where} 第 ${ki + 1} 个关键帧没有任何数值，已丢弃`); return; }
        if (seen[at]) warn(`${where} 有重复的 at=${at}，后者覆盖前者`);
        seen[at] = true;
        frames.push({ at, easing, values });
      });
      if (!frames.length) { warn(`${where}（${tr.part}）没有可用的关键帧，已丢弃`); return; }

      frames.sort((a, b) => a.at - b.at);   // 乱序直接排好，不算错
      const track = { part: tr.part, keys: Object.keys(used), keyframes: resolveFrames(frames, warn, where) };
      const p = tr.pivot;
      if (isObj(p) && num(p.x) != null && num(p.y) != null) {
        track.pivot = { x: num(p.x), y: num(p.y) };
      }
      tracks.push(track);
    });

    if (!tracks.length) return { error: `动画 ${name} 没有可用轨道` };
    return { animation: { durationMs, loop, tracks } };
  }

  // 入口：raw 可以是 JSON.parse 出来的对象，也可以是字符串
  function normalize(raw, opts) {
    const warnings = [];
    const warn = (m) => { warnings.push(m); if (opts && typeof opts.onWarn === 'function') opts.onWarn(m); };
    let doc = raw;
    if (typeof doc === 'string') {
      try { doc = JSON.parse(doc); } catch (e) { return fail('animations.json 不是合法 JSON'); }
    }
    if (!isObj(doc)) return fail('animations.json 顶层必须是对象');

    const version = doc.version === undefined ? ANIM_FILE_VERSION : num(doc.version);
    if (version !== ANIM_FILE_VERSION) {
      return fail(`不支持的动画文件版本：${doc.version}（当前只认 ${ANIM_FILE_VERSION}）`);
    }
    if (!isObj(doc.animations) || !Object.keys(doc.animations).length) {
      return fail('animations.json 里没有任何动画');
    }
    const names = Object.keys(doc.animations);
    const limit = getLimits().animations;
    if (names.length > limit) return fail(`动画数量超过 ${limit} 条上限`);

    const animations = {};
    for (const name of names) {
      const r = normalizeAnimation(name, doc.animations[name], warn);
      if (r.error) return fail(r.error);
      animations[name] = r.animation;
    }
    return { ok: true, version: ANIM_FILE_VERSION, animations, warnings };
  }

  return {
    ANIM_FILE_VERSION, EASINGS, LOOPS, TRACK_KEYS, TRACK_DEFAULT, DEFAULTS, VALUE_RANGE, NAME_RE,
    normalize
  };
});
