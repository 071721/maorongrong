const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cat', {
  getSettings: (cb) => ipcRenderer.once('settings-data', (_e, data) => cb(data)),
  onState: (cb) => ipcRenderer.on('settings-state', (_e, state) => cb(state)),
  onShortcutResult: (cb) => ipcRenderer.on('shortcut-result', (_e, res) => cb(res)),
  saveSettings: (settings) => ipcRenderer.send('save-settings', settings),
  applySettings: (settings) => ipcRenderer.send('apply-settings', settings),
  registerShortcut: (acc) => ipcRenderer.send('register-shortcut', acc),
  closeSettings: () => ipcRenderer.send('close-settings'),
  dragSettings: (x, y) => ipcRenderer.send('drag-settings', {
    x: x * (window.devicePixelRatio || 1), y: y * (window.devicePixelRatio || 1)
  }),
  checkUpdate: () => ipcRenderer.send('check-update'),
  openFeedback: () => ipcRenderer.send('open-feedback'),
  getTypingCount: () => ipcRenderer.invoke('get-typing-count'),
  exportConfig: () => ipcRenderer.invoke('export-config'),
  importConfig: () => ipcRenderer.invoke('import-config'),
  // 宠物切换（v0.3.3）：列表与切换都走主进程 PetPackageManager，和托盘菜单
  // 同一套流程；切换结果由 pet:active 广播回来（成功/失败都会广播）。
  getPets: () => ipcRenderer.invoke('pet:list'),
  switchPet: (id) => ipcRenderer.send('pet:switch', id),
  onPetActive: (cb) => ipcRenderer.on('pet:active', (_e, info) => cb(info)),
});
