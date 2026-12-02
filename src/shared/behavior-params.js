'use strict';
/* 行为参数表（纯函数，主进程与渲染层共用）。
   v0.5.1 第三批：宠物包里的 behaviors/*.json 以前只是摆设，节奏全写死在 adapter 里。
   现在统一由这里归一化：缺项回落内置默认值，越界的夹到安全区间，
   第三方宠物包只要在自己的 behaviors 文件里写几行就能调节奏，不用改代码。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRRBehavior = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  // 与内置猫咪包 pets/official/cat/behaviors/default.json 的数值保持一致
  const DEFAULTS = {
    sleep: { afterMs: 300000, wakeShakeMs: 360 },
    blink: { everyMs: [2200, 5400], durationMs: 110 },
    idle: { everyMs: [3500, 8500] },
    groom: { chance: 0.6, checkEveryMs: [6000, 10000], durationMs: [3000, 4500], restMs: [15000, 30000] },
    typing: { lookMs: 1600, autoReleaseMs: 2000 },
    happy: { tailWagMs: 1600 }
  };

  // 每项的安全区间：[最小值, 最大值]，以及是否成对
  const LIMITS = {
    'sleep.afterMs': [60000, 7200000],
    'sleep.wakeShakeMs': [100, 2000],
    'blink.everyMs': [300, 120000],
    'blink.durationMs': [40, 2000],
    'idle.everyMs': [500, 300000],
    'groom.chance': [0, 1],
    'groom.checkEveryMs': [1000, 120000],
    'groom.durationMs': [500, 30000],
    'groom.restMs': [0, 300000],
    'typing.lookMs': [200, 10000],
    'typing.autoReleaseMs': [200, 10000],
    'happy.tailWagMs': [200, 10000]
  };

  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function readNum(raw, path, fallback) {
    const lim = LIMITS[path];
    if (!isNum(raw)) return fallback;
    if (!lim) return raw;
    return Math.round(clampNum(raw, lim[0], lim[1]));
  }

  // 概率类参数不能四舍五入（0.25 不能被抹成 0）
  function readFloat(raw, path, fallback) {
    const lim = LIMITS[path];
    if (!isNum(raw)) return fallback;
    if (!lim) return raw;
    return clampNum(raw, lim[0], lim[1]);
  }

  // 区间参数：接受 [a,b] 或单个数字；顺序颠倒自动交换，越界夹住
  function readRange(raw, path, fallback) {
    const lim = LIMITS[path];
    let a, b;
    if (Array.isArray(raw) && raw.length >= 2 && isNum(raw[0]) && isNum(raw[1])) {
      a = raw[0]; b = raw[1];
    } else if (isNum(raw)) {
      a = raw; b = raw;
    } else {
      return fallback.slice();
    }
    if (!lim) return [a, b];
    a = Math.round(clampNum(a, lim[0], lim[1]));
    b = Math.round(clampNum(b, lim[0], lim[1]));
    return a <= b ? [a, b] : [b, a];
  }

  /**
   * 把宠物包里的原始 behaviors JSON 归一化成完整参数表。
   * @param {object} raw  behaviors 文件的解析结果（可为 null / 任意脏数据）
   * @returns {object} 与 DEFAULTS 同构的干净对象
   */
  function normalize(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const sub = (k) => (src[k] && typeof src[k] === 'object' ? src[k] : {});
    return {
      sleep: {
        afterMs: readNum(sub('sleep').afterMs, 'sleep.afterMs', DEFAULTS.sleep.afterMs),
        wakeShakeMs: readNum(sub('sleep').wakeShakeMs, 'sleep.wakeShakeMs', DEFAULTS.sleep.wakeShakeMs)
      },
      blink: {
        everyMs: readRange(sub('blink').everyMs, 'blink.everyMs', DEFAULTS.blink.everyMs),
        durationMs: readNum(sub('blink').durationMs, 'blink.durationMs', DEFAULTS.blink.durationMs)
      },
      idle: {
        everyMs: readRange(sub('idle').everyMs, 'idle.everyMs', DEFAULTS.idle.everyMs)
      },
      groom: {
        chance: readFloat(sub('groom').chance, 'groom.chance', DEFAULTS.groom.chance),
        checkEveryMs: readRange(sub('groom').checkEveryMs, 'groom.checkEveryMs', DEFAULTS.groom.checkEveryMs),
        durationMs: readRange(sub('groom').durationMs, 'groom.durationMs', DEFAULTS.groom.durationMs),
        restMs: readRange(sub('groom').restMs, 'groom.restMs', DEFAULTS.groom.restMs)
      },
      typing: {
        lookMs: readNum(sub('typing').lookMs, 'typing.lookMs', DEFAULTS.typing.lookMs),
        autoReleaseMs: readNum(sub('typing').autoReleaseMs, 'typing.autoReleaseMs', DEFAULTS.typing.autoReleaseMs)
      },
      happy: {
        tailWagMs: readNum(sub('happy').tailWagMs, 'happy.tailWagMs', DEFAULTS.happy.tailWagMs)
      }
    };
  }

  /** 在 [min,max] 区间里随机取一个整数毫秒。 */
  function pick(range) {
    const r = Array.isArray(range) && range.length >= 2 ? range : [0, 0];
    return Math.round(r[0] + Math.random() * Math.max(0, r[1] - r[0]));
  }

  return { DEFAULTS, LIMITS, normalize, pick };
});
