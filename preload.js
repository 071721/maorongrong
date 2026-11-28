const { contextBridge, ipcRenderer } = require('electron');

// v0.3：保留 window.cat 兼容层；新增 onEvent（标准事件流）与 onPetLoad（宠物装载）
contextBridge.exposeInMainWorld('cat', {
  // ---- v0.3 标准事件与宠物 ----
  onEvent: (cb) => ipcRenderer.on('platform:event', (_e, event) => cb(event)),
  onPetLoad: (cb) => ipcRenderer.on('pet:load', (_e, data) => cb(data)),
  // 装载结果回报（P1-1）：渲染层装载成功/失败都告诉主进程，主进程据此持久化或回滚
  petLoadResult: (r) => ipcRenderer.send('pet:load-result', r),
  // ---- 旧通道（兼容层；部分设置窗口仍在用） ----
  onKeyError: (cb) => ipcRenderer.on('key-error', (_e, msg) => cb(msg)),
  onShortcut: (cb) => ipcRenderer.on('shortcut', (_e, action) => cb(action)),
  onState: (cb) => ipcRenderer.on('settings-state', (_e, state) => cb(state)),
  onVisibility: (cb) => ipcRenderer.on('visibility', (_e, v) => cb(v)),
  setInteractive: (v) => ipcRenderer.send('set-interactive', v),
  setSetting: (key, value) => ipcRenderer.send('set-setting', key, value),
  getSettings: (cb) => ipcRenderer.once('settings-data', (_e, data) => cb(data)),
  saveSettings: (settings) => ipcRenderer.send('save-settings', settings),
  checkUpdate: () => ipcRenderer.send('check-update'),
  openSettings: () => ipcRenderer.send('open-settings'),
  dragBegin: (x, y) => ipcRenderer.send('drag-begin', {
    x: x * (window.devicePixelRatio || 1), y: y * (window.devicePixelRatio || 1)
  }),
  dragEnd: () => ipcRenderer.send('drag-end'),
  quit: () => ipcRenderer.send('app-quit'),
});
