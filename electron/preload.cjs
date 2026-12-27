const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('electronAPI', {
  isElectron: true,
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
  storage: {
    getDataDir: () => ipcRenderer.invoke('storage:getDataDir'),
    readJson: (relativePath) => ipcRenderer.invoke('storage:readJson', relativePath),
    writeJson: (relativePath, data) => ipcRenderer.invoke('storage:writeJson', relativePath, data),
    saveMedia: (relativePath, base64OrDataUrl) =>
      ipcRenderer.invoke('storage:saveMedia', relativePath, base64OrDataUrl),
    readMediaDataUrl: (filePath) => ipcRenderer.invoke('storage:readMediaDataUrl', filePath),
    deleteFile: (relativePath) => ipcRenderer.invoke('storage:deleteFile', relativePath),
  },
});

contextBridge.exposeInMainWorld('cameraAPI', {
  initialize: () => ipcRenderer.invoke('camera:initialize'),
  discover: () => ipcRenderer.invoke('camera:discover'),
  connect: (deviceId) => ipcRenderer.invoke('camera:connect', deviceId),
  disconnect: () => ipcRenderer.invoke('camera:disconnect'),
  getStatus: () => ipcRenderer.invoke('camera:getStatus'),
  startLiveView: () => ipcRenderer.invoke('camera:startLiveView'),
  stopLiveView: () => ipcRenderer.invoke('camera:stopLiveView'),
  capturePhoto: () => ipcRenderer.invoke('camera:capturePhoto'),
  autofocus: () => ipcRenderer.invoke('camera:autofocus'),
  getExposureSettings: () => ipcRenderer.invoke('camera:getExposureSettings'),
  setExposureSetting: (key, value) => ipcRenderer.invoke('camera:setExposureSetting', key, value),
  resetExposureSettings: () => ipcRenderer.invoke('camera:resetExposureSettings'),
  onStatusChanged: (callback) => subscribe('camera:statusChanged', callback),
  onLiveViewFrame: (callback) => subscribe('camera:liveViewFrame', callback),
  onCaptureProgress: (callback) => subscribe('camera:captureProgress', callback),
  onCaptureCompleted: (callback) => subscribe('camera:captureCompleted', callback),
  onError: (callback) => subscribe('camera:error', callback),
});
