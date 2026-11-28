const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('setup', {
  info: () => ipcRenderer.invoke('setup-info'),
  chooseDir: () => ipcRenderer.invoke('choose-dir'),
  install: (opts) => ipcRenderer.invoke('install', opts),
  quit: () => ipcRenderer.invoke('setup-quit'),
});
