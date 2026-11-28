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
});
