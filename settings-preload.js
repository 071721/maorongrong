const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cat', {
  getSettings: (cb) => ipcRenderer.once('settings-data', (_e, data) => cb(data)),
  onState: (cb) => ipcRenderer.on('settings-state', (_e, state) => cb(state)),
  onShortcutResult: (cb) => ipcRenderer.on('shortcut-result', (_e, res) => cb(res)),
  onDesktopShortcutResult: (cb) => ipcRenderer.on('desktop-shortcut-result', (_e, res) => cb(res)),
  saveSettings: (settings) => ipcRenderer.send('save-settings', settings),
  applySettings: (settings) => ipcRenderer.invoke('apply-settings', settings),
  registerShortcut: (acc) => ipcRenderer.send('register-shortcut', acc),
  closeSettings: () => ipcRenderer.send('close-settings'),
  dragSettings: (x, y) => ipcRenderer.send('drag-settings', {
    x: x * (window.devicePixelRatio || 1), y: y * (window.devicePixelRatio || 1)
  }),
  // 自绘标题栏的窗口控制
  minSettings: () => ipcRenderer.send('min-settings'),
  toggleMaxSettings: () => ipcRenderer.send('toggle-max-settings'),
  onWinState: (cb) => ipcRenderer.on('settings-win-state', (_e, state) => cb(state)),
  checkUpdate: () => ipcRenderer.send('check-update'),
  openFeedback: () => ipcRenderer.send('open-feedback'),
  openMail: () => ipcRenderer.send('open-mail'),
  getTypingCount: () => ipcRenderer.invoke('get-typing-count'),
  getBuildInfo: () => ipcRenderer.invoke('get-build-info'),
  getUpdateNotes: () => ipcRenderer.invoke('get-update-notes'),
  markUpdateSeen: (version) => ipcRenderer.send('mark-update-seen', version),
  // 第 5/6 条：撤销与恢复默认
  undoSettings: () => ipcRenderer.invoke('undo-settings'),
  resetSettings: (keys) => ipcRenderer.invoke('reset-settings', keys),
  // 第 7 条：演示一下（临时行为，不写设置）
  demoBehavior: (kind) => ipcRenderer.send('demo-behavior', kind),
  exportConfig: () => ipcRenderer.invoke('export-config'),
  importConfig: () => ipcRenderer.invoke('import-config'),
  // 宠物切换（v0.3.3）：列表与切换都走主进程 PetPackageManager，和托盘菜单
  // 同一套流程；切换结果由 pet:active 广播回来（成功/失败都会广播）。
  getPets: () => ipcRenderer.invoke('pet:list'),
  switchPet: (id) => ipcRenderer.send('pet:switch', id),
  onPetActive: (cb) => ipcRenderer.on('pet:active', (_e, info) => cb(info)),
  // 第三批：第三方 .mrpet 安装 / 卸载（主进程负责选文件与安全校验）
  installPet: () => ipcRenderer.invoke('pet:install'),
  uninstallPet: (id) => ipcRenderer.invoke('pet:uninstall', id),
});
