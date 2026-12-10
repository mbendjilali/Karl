const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  send: (cmd, value) => ipcRenderer.send('bar', { cmd, value }),
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s)),
  onMenuClose: (cb) => ipcRenderer.on('menu-close', () => cb()),
});
