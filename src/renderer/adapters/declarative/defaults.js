/* 毛茸茸 v0.6.0 Batch 3 — 声明式渲染层默认值
   只放「渲染层自己决定、宠物包管不着」的调参：切换动画的淡入时长、默认数值。
   格式与上限在 src/shared/animation-schema.js，别重复定义。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRRDeclDefaults = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const TRACK_DEFAULT = { translateX: 0, translateY: 0, rotate: 0, scaleX: 1, scaleY: 1, opacity: 1 };
  const TRACK_KEYS = ['translateX', 'translateY', 'rotate', 'scaleX', 'scaleY', 'opacity'];

  // 切换动画时从当前姿态插到新动画首帧，120ms 足够遮住跳变又不显拖沓
  const FADE_MS = 120;
  // 单帧 dt 上限：窗口切回来、系统卡顿时不要让动画一下跳过去
  const MAX_FRAME_MS = 200;

  // 包里没写 idle 时的兜底：整只宠物极缓地「呼吸」一下。
  // 优先挑整体部位，挑不到就不动（宁可静止，也不要让局部乱飘）。
  function fallbackIdle(partNames) {
    const names = Array.isArray(partNames) ? partNames : [];
    const part = ['root', 'body', 'pet-root'].filter((p) => names.indexOf(p) >= 0)[0];
    if (!part) return null;
    return {
      durationMs: 3200,
      loop: 'loop',
      tracks: [{
        part,
        keyframes: [
          { at: 0, easing: 'ease-in-out', translateY: 0 },
          { at: 0.5, easing: 'ease-in-out', translateY: -1.5 },
          { at: 1, easing: 'ease-in-out', translateY: 0 }
        ]
      }]
    };
  }

  return { TRACK_DEFAULT, TRACK_KEYS, FADE_MS, MAX_FRAME_MS, fallbackIdle };
});
