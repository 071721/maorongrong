'use strict';
/* 窗口几何的纯函数（不碰 Electron），主进程与回归测试共用。
   v0.4.1 第三批第 11 条：全屏躲位、退出恢复、卡住收屏都走这里，便于单测。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRRWinUtils = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // 右下角停靠位置：窗口完全落在工作区里，留一点边距（任务栏已被 workArea 扣掉）
  function dockToCorner(area, w, h, margin) {
    const m = Number.isFinite(margin) ? margin : 8;
    const aw = Math.max(0, Math.floor(area.width));
    const ah = Math.max(0, Math.floor(area.height));
    const x = area.x + Math.max(0, aw - w - m);
    const y = area.y + Math.max(0, ah - h - m);
    return { x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h) };
  }

  // 窗口是否还「看得见」：与任一工作区至少重叠 MIN_VISIBLE px 宽、高（v0.6.5：40 → 60）。
  // 全屏退出后 window 被挤到屏外 / 被游戏改坐标时用它判定要不要收回来；
  // 启动恢复也用它——还留得住一角 60px 就当「用户是故意放那儿的」，原样恢复不硬夹。
  const MIN_VISIBLE = 60;
  function visibleIn(rect, areas) {
    if (!rect) return false;
    const list = Array.isArray(areas) ? areas : [areas];
    return list.some((a) => {
      if (!a) return false;
      const ix = Math.min(rect.x + rect.width, a.x + a.width) - Math.max(rect.x, a.x);
      const iy = Math.min(rect.y + rect.height, a.y + a.height) - Math.max(rect.y, a.y);
      return ix >= MIN_VISIBLE && iy >= MIN_VISIBLE;
    });
  }

  // 把任意矩形收敛进指定工作区（尺寸不变，只挪位置）
  function clampRect(rect, area) {
    const w = Math.min(rect.width, area.width);
    const h = Math.min(rect.height, area.height);
    return {
      x: Math.round(clamp(rect.x, area.x, area.x + area.width - w)),
      y: Math.round(clamp(rect.y, area.y, area.y + area.height - h)),
      width: Math.round(w),
      height: Math.round(h)
    };
  }

  return { dockToCorner, visibleIn, clampRect, MIN_VISIBLE };
});
