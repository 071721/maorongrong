/* 毛茸茸 v0.6.0 Batch 2 — 声明式宠物资源上限（主进程/渲染层共用）
   UMD：主进程 require()，渲染层挂 window.MRRLimits。
   数值集中在这里，改一处两边都生效；设计文档 §5.4 给的是初始值。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.MRRLimits = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const LIMITS = {
    svgBytes: 2 * 1024 * 1024,      // 外观 SVG 文件大小
    svgNodes: 5000,                 // SVG 节点数量
    pathDataLength: 100 * 1024,     // 单个 path 的 d 长度
    parts: 100,                     // data-part 部位数量
    depth: 32,                      // 嵌套深度
    animBytes: 256 * 1024,          // 单个动画文件
    animations: 64,                 // 动画数量
    tracksPerAnimation: 32,         // 单条动画的轨道数
    keyframesPerTrack: 64,          // 单条轨道的关键帧数
    behaviorStates: 32,             // behaviors.json 的状态数量
    behaviorTransitions: 64,        // behaviors.json 的转移条数
    behaviorBytes: 64 * 1024        // behaviors.json 文件大小
  };
  return { LIMITS };
});
