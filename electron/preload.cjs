const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
  storage: {
    getDataDir: () => ipcRenderer.invoke('storage:getDataDir'),
    readJson: (relativePath) => ipcRenderer.invoke('storage:readJson', relativePath),
    writeJson: (relativePath, data) => ipcRenderer.invoke('storage:writeJson', relativePath, data),
    saveMedia: (relativePath, base64OrBuffer) =>
      ipcRenderer.invoke('storage:saveMedia', relativePath, base64OrBuffer),
    readMediaPath: (relativePath) => ipcRenderer.invoke('storage:readMediaPath', relativePath),
    deleteFile: (relativePath) => ipcRenderer.invoke('storage:deleteFile', relativePath),
  },
  cameraBridge: {
    getStatus: () => ipcRenderer.invoke('bridge:status'),
    restart: () => ipcRenderer.invoke('bridge:restart'),
  },
});
