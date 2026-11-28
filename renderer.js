/* 毛茸茸 v0.3 — 渲染层入口（薄）
   v0.1~v0.2 的全部猫咪逻辑已迁移到 src/renderer/adapters/cat/cat-adapter.js，
   这里只负责把平台装配起来：PetHost 接管设置、标准事件与宠物装载。 */
(() => {
  const host = new window.MRRPetHost();
  host.start();
  // 供离屏验证脚本使用（正常运行不影响）
  window.__mrrHost = host;
})();
