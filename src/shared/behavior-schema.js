'use strict';
/* 声明式行为格式 v1（主进程 / 渲染层 / 校验工具共用）
   v0.6.0 Batch 4：behaviors.json 读懂「什么时候播哪个动画」。

   形状是一台很小的状态机：
     { version: 1, initial: "idle",
       states: { idle: { animation: "idle", timeout: { afterMs: [3500, 8500], to: "idle" } },
                 typing: { animation: "typing", timeout: { afterMs: 2000, to: "idle" } },
                 happy: { animation: "happy", once: true, next: "idle" } },
       transitions: [ { from: "*", on: "keyboard.activity", match: { state: "down" }, to: "typing" } ] }

   规则：
     - states 是状态，进入状态就播它声明的动画（one-shot 用 once + next 回退）；
     - transitions 由事件触发：from 为 "*" 表示任意状态；
     - timeout 是「在这个状态待满 N 毫秒后自动转走」，N 写成 [min,max] 时按区间随机；
     - 和 behavior-params 一样：结构性错误判错，能修的修好并记 warning。 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRRBehaviorSchema = api;
})(typeof window !== 'undefined' ? window : globalThis, (root) => {
  function getLimits() {
    if (root && root.MRRLimits && root.MRRLimits.LIMITS) return root.MRRLimits.LIMITS;
    return require('./declarative-limits').LIMITS;
  }

  const BEHAVIOR_FILE_VERSION = 1;
  const NAME_RE = /^[a-z][a-z0-9-]{0,31}$/;
  const TIMEOUT_RANGE = [100, 600000];
  const COOLDOWN_RANGE = [0, 60000];
  const MAX_MATCH_KEYS = 8;

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function num(v) { const n = Number(v); return Number.isFinite(n) ? n : null; }
  function fail(error) { return { ok: false, error }; }

  // 超时区间：数字 = 固定，数组 = 随机区间（顺序颠倒自动交换）
  function readRange(v, warn, where) {
    let lo = null;
    let hi = null;
    if (Array.isArray(v)) {
      if (v.length !== 2) return { error: `${where} 必须是数字或 [min,max]` };
      lo = num(v[0]);
      hi = num(v[1]);
      if (lo == null || hi == null) return { error: `${where} 的区间必须是两个数字` };
      if (lo > hi) { warn(`${where} 的区间顺序颠倒，已交换`); const t = lo; lo = hi; hi = t; }
    } else {
      lo = num(v);
      hi = lo;
      if (lo == null) return { error: `${where} 必须是数字或 [min,max]` };
    }
    if (lo < TIMEOUT_RANGE[0] || hi > TIMEOUT_RANGE[1]) {
      return { error: `${where} 必须在 ${TIMEOUT_RANGE[0]}–${TIMEOUT_RANGE[1]} 毫秒之间` };
    }
    return { min: lo, max: hi };
  }

  function normalizeState(name, raw, warn, stateNames, animations) {
    if (!isObj(raw)) return { error: `状态 ${name} 必须是对象` };
    if (!NAME_RE.test(name)) warn(`状态名 ${name} 不符合小写命名规范（仍按声明使用）`);

    const animation = raw.animation;
    if (typeof animation !== 'string' || !animation) {
      return { error: `状态 ${name} 缺少 animation` };
    }
    if (animations && animations.indexOf(animation) < 0) {
      warn(`状态 ${name} 指向的动画 ${animation} 不在 animations.json 里，进入该状态时不会有动画`);
    }

    const once = raw.once === undefined ? false : !!raw.once;
    const st = { animation, once };

    if (once) {
      if (raw.next !== undefined) {
        if (typeof raw.next !== 'string' || stateNames.indexOf(raw.next) < 0) {
          return { error: `状态 ${name} 的 next 指向不存在的状态：${raw.next}` };
        }
        st.next = raw.next;
      }
    } else if (raw.next !== undefined) {
      warn(`状态 ${name} 没有 once，next 已忽略`);
    }

    if (raw.timeout !== undefined) {
      const t = raw.timeout;
      if (!isObj(t)) {
        warn(`状态 ${name} 的 timeout 必须是对象，已忽略`);
      } else {
        if (typeof t.to !== 'string' || stateNames.indexOf(t.to) < 0) {
          return { error: `状态 ${name} 的 timeout.to 指向不存在的状态：${t.to}` };
        }
        const r = readRange(t.afterMs, warn, `状态 ${name} 的 timeout.afterMs`);
        if (r.error) return { error: r.error };
        st.timeout = { min: r.min, max: r.max, to: t.to };
      }
    }
    return { state: st };
  }

  function normalizeTransition(raw, i, warn, stateNames, eventTypes) {
    const where = `第 ${i + 1} 条转移`;
    if (!isObj(raw)) return { error: `${where} 必须是对象` };

    const from = raw.from === undefined ? '*' : String(raw.from);
    if (from !== '*' && stateNames.indexOf(from) < 0) {
      warn(`${where} 的 from 指向不存在的状态 ${from}，已丢弃`);
      return { drop: true };
    }
    if (typeof raw.on !== 'string' || !raw.on) return { error: `${where} 缺少 on（事件类型）` };
    if (eventTypes && eventTypes.indexOf(raw.on) < 0) {
      warn(`${where} 的事件 ${raw.on} 不在已知事件类型里（仍按声明匹配）`);
    }
    if (typeof raw.to !== 'string' || stateNames.indexOf(raw.to) < 0) {
      return { error: `${where} 的 to 指向不存在的状态：${raw.to}` };
    }

    const match = {};
    if (raw.match !== undefined) {
      if (!isObj(raw.match)) {
        warn(`${where} 的 match 必须是对象，已忽略`);
      } else {
        const keys = Object.keys(raw.match).slice(0, MAX_MATCH_KEYS);
        if (Object.keys(raw.match).length > MAX_MATCH_KEYS) {
          warn(`${where} 的 match 超过 ${MAX_MATCH_KEYS} 个条件，多余的已忽略`);
        }
        keys.forEach((k) => {
          const v = raw.match[k];
          if (v === null || ['string', 'number', 'boolean'].indexOf(typeof v) < 0) {
            warn(`${where} 的 match.${k} 不是字符串/数字/布尔，已忽略`);
            return;
          }
          match[k] = v;
        });
      }
    }

    let cooldownMs = 0;
    if (raw.cooldownMs !== undefined) {
      const c = num(raw.cooldownMs);
      if (c == null) warn(`${where} 的 cooldownMs 不是数字，按 0 处理`);
      else if (c < COOLDOWN_RANGE[0] || c > COOLDOWN_RANGE[1]) {
        cooldownMs = Math.min(COOLDOWN_RANGE[1], Math.max(COOLDOWN_RANGE[0], c));
        warn(`${where} 的 cooldownMs 超出 ${COOLDOWN_RANGE[0]}–${COOLDOWN_RANGE[1]}，已夹到 ${cooldownMs}`);
      } else cooldownMs = c;
    }

    return { transition: { from, on: raw.on, match, to: raw.to, cooldownMs } };
  }

  // opts.animations：animations.json 里的动画名（用于 warning）
  // opts.eventTypes：已知事件类型（用于 warning）
  function normalize(raw, opts) {
    const o = opts || {};
    const warnings = [];
    const warn = (m) => { warnings.push(m); if (typeof o.onWarn === 'function') o.onWarn(m); };

    let doc = raw;
    if (typeof doc === 'string') {
      try { doc = JSON.parse(doc); } catch (e) { return fail('behaviors.json 不是合法 JSON'); }
    }
    if (!isObj(doc)) return fail('behaviors.json 顶层必须是对象');

    const version = doc.version === undefined ? BEHAVIOR_FILE_VERSION : num(doc.version);
    if (version !== BEHAVIOR_FILE_VERSION) {
      return fail(`不支持的行为文件版本：${doc.version}（当前只认 ${BEHAVIOR_FILE_VERSION}）`);
    }
    if (!isObj(doc.states) || !Object.keys(doc.states).length) return fail('behaviors.json 里没有任何状态');

    const stateNames = Object.keys(doc.states);
    if (stateNames.length > getLimits().behaviorStates) {
      return fail(`状态数量超过 ${getLimits().behaviorStates} 个上限`);
    }

    const states = {};
    for (const name of stateNames) {
      const r = normalizeState(name, doc.states[name], warn, stateNames, o.animations);
      if (r.error) return fail(r.error);
      states[name] = r.state;
    }

    const initial = doc.initial === undefined ? stateNames[0] : String(doc.initial);
    if (stateNames.indexOf(initial) < 0) return fail(`initial 指向不存在的状态：${doc.initial}`);

    let transitions = [];
    if (doc.transitions !== undefined) {
      if (!Array.isArray(doc.transitions)) return fail('transitions 必须是数组');
      if (doc.transitions.length > getLimits().behaviorTransitions) {
        return fail(`转移数量超过 ${getLimits().behaviorTransitions} 条上限`);
      }
      for (let i = 0; i < doc.transitions.length; i += 1) {
        const r = normalizeTransition(doc.transitions[i], i, warn, stateNames, o.eventTypes);
        if (r.error) return fail(r.error);
        if (r.transition) transitions.push(r.transition);
      }
    }

    // 精确 from 优先于 "*"：同类里先声明的先匹配，剩下的交给引擎
    transitions = transitions.filter(Boolean);
    return { ok: true, version: BEHAVIOR_FILE_VERSION, initial, states, transitions, warnings };
  }

  return {
    BEHAVIOR_FILE_VERSION, NAME_RE, TIMEOUT_RANGE, COOLDOWN_RANGE, MAX_MATCH_KEYS,
    normalize
  };
});
