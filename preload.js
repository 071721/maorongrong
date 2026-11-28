const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cat', {
  onKey: (cb) => ipcRenderer.on('key', (_e, payload) => cb(payload)),
  onKeyError: (cb) => ipcRenderer.on('key-error', (_e, msg) => cb(msg)),
  onWheel: (cb) => ipcRenderer.on('wheel', (_e) => cb()),
  onMouseMove: (cb) => ipcRenderer.on('mouse-move', (_e, p) => cb(p)),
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
