const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const readline = require('readline');
const { spawn } = require('child_process');

let mainWindow = null;
let cameraProcess = null;
let nextReqId = 1;
const pendingRequests = new Map();

let cameraStatus = {
  state: 'DISCONNECTED',
  initialized: false,
  connected: false,
  liveViewActive: false,
  cameraModel: 'Canon EOS 7D',
  portName: '',
  measuredFps: 0,
  lastCaptureAt: null,
  lastError: null,
};

function getBaseDataDir() {
  return path.join(app.getPath('appData'), 'PhotoboothByAndra');
}

function ensureAppDirectories() {
  const base = getBaseDataDir();
  const dirs = [
    path.join(base, 'data', 'settings'),
    path.join(base, 'data', 'templates'),
    path.join(base, 'data', 'sessions'),
    path.join(base, 'data', 'metadata'),
    path.join(base, 'media', 'photos'),
    path.join(base, 'media', 'videos'),
    path.join(base, 'media', 'compositions'),
    path.join(base, 'media', 'temporary'),
    path.join(base, 'logs'),
  ];
  for (const dir of dirs) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return base;
}

function resolveSafePath(relativePath) {
  const base = ensureAppDirectories();
  const clean = String(relativePath || '').replace(/^[/\\]+/, '');
  const target = path.resolve(base, clean);
  if (!target.startsWith(base)) {
    throw new Error('Invalid storage path');
  }
  return target;
}

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function ensureCameraService() {
  if (cameraProcess) return true;
  if (process.platform !== 'win32') {
    cameraStatus = {
      ...cameraStatus,
      state: 'ERROR',
      lastError: 'Canon EDSDK native service requires Windows.',
    };
    sendToRenderer('camera:statusChanged', cameraStatus);
    return false;
  }

  const serviceDir = app.isPackaged
    ? path.join(process.resourcesPath, 'canon-camera-service')
    : path.join(__dirname, '..', 'native', 'canon-camera-service');

  const exePath = path.join(serviceDir, 'bin', 'Release', 'net8.0-windows', 'PhotoboothAndra.CanonService.exe');
  const rootExePath = path.join(serviceDir, 'PhotoboothAndra.CanonService.exe');
  const csprojPath = path.join(serviceDir, 'PhotoboothAndra.CanonService.csproj');
  const photosDir = path.join(ensureAppDirectories(), 'media', 'photos');

  try {
    if (fs.existsSync(rootExePath)) {
      cameraProcess = spawn(rootExePath, [photosDir], { cwd: serviceDir, windowsHide: true });
    } else if (fs.existsSync(exePath)) {
      cameraProcess = spawn(exePath, [photosDir], { cwd: path.dirname(exePath), windowsHide: true });
    } else if (fs.existsSync(csprojPath)) {
      cameraProcess = spawn('dotnet', ['run', '-c', 'Release', '--', photosDir], {
        cwd: serviceDir,
        windowsHide: true,
      });
    } else {
      cameraStatus = {
        ...cameraStatus,
        state: 'ERROR',
        lastError: 'Canon EDSDK native service not found in native/canon-camera-service/.',
      };
      sendToRenderer('camera:statusChanged', cameraStatus);
      return false;
    }

    const rl = readline.createInterface({ input: cameraProcess.stdout });
    rl.on('line', (line) => {
      if (!line.trim()) return;
      try {
        const msg = JSON.parse(line);
        if (msg.type === 'response' && msg.id) {
          const pending = pendingRequests.get(msg.id);
          if (pending) {
            pendingRequests.delete(msg.id);
            if (msg.ok) pending.resolve(msg.result);
            else pending.reject(new Error(msg.error || 'Camera command failed'));
          }
        } else if (msg.type === 'event') {
          if (msg.event === 'statusChanged' && msg.data) {
            cameraStatus = msg.data;
            sendToRenderer('camera:statusChanged', msg.data);
          } else if (msg.event === 'captureProgress') {
            sendToRenderer('camera:captureProgress', msg.data);
          } else if (msg.event === 'captureCompleted') {
            sendToRenderer('camera:captureCompleted', msg.data);
          } else if (msg.event === 'error') {
            sendToRenderer('camera:error', msg.data);
          }
        } else if (msg.type === 'frame' && msg.data) {
          sendToRenderer('camera:liveViewFrame', msg.data);
        }
      } catch {
        // ignore non-JSON stdout lines
      }
    });

    cameraProcess.on('exit', (code) => {
      cameraProcess = null;
      for (const [, p] of pendingRequests) {
        p.reject(new Error(`Canon service exited (code ${code})`));
      }
      pendingRequests.clear();
      cameraStatus = {
        ...cameraStatus,
        connected: false,
        liveViewActive: false,
        state: 'DISCONNECTED',
      };
      sendToRenderer('camera:statusChanged', cameraStatus);
    });

    return true;
  } catch (err) {
    cameraStatus = {
      ...cameraStatus,
      state: 'ERROR',
      lastError: err.message,
    };
    sendToRenderer('camera:statusChanged', cameraStatus);
    return false;
  }
}

function sendCameraCommand(cmd, extra = {}) {
  if (!ensureCameraService()) {
    return Promise.reject(new Error(cameraStatus.lastError || 'Canon EDSDK service unavailable.'));
  }
  const id = String(nextReqId++);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (pendingRequests.has(id)) {
        pendingRequests.delete(id);
        reject(new Error(`Camera command timed out: ${cmd}`));
      }
    }, 20000);

    pendingRequests.set(id, {
      resolve: (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      reject: (err) => {
        clearTimeout(timer);
        reject(err);
      },
    });

    cameraProcess.stdin.write(JSON.stringify({ id, cmd, ...extra }) + '\n');
  });
}

function createWindow() {
  ensureAppDirectories();

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'Photobooth by Encang',
    autoHideMenuBar: true,
    backgroundColor: '#FAFAFC',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (process.env.ELECTRON_START_URL) {
    mainWindow.loadURL(process.env.ELECTRON_START_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// App & Storage IPC
ipcMain.handle('app:getInfo', () => ({
  version: app.getVersion(),
  platform: process.platform,
  isPackaged: app.isPackaged,
  dataDir: getBaseDataDir(),
}));

ipcMain.handle('storage:getDataDir', () => ensureAppDirectories());
ipcMain.handle('storage:readJson', (_event, relativePath) => {
  const target = resolveSafePath(relativePath);
  if (!fs.existsSync(target)) return null;
  return JSON.parse(fs.readFileSync(target, 'utf-8'));
});
ipcMain.handle('storage:writeJson', (_event, relativePath, data) => {
  const target = resolveSafePath(relativePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, JSON.stringify(data, null, 2), 'utf-8');
  return true;
});
ipcMain.handle('storage:saveMedia', (_event, relativePath, base64OrDataUrl) => {
  const target = resolveSafePath(relativePath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const str = String(base64OrDataUrl || '');
  const base64 = str.includes(',') ? str.split(',')[1] : str;
  fs.writeFileSync(target, Buffer.from(base64, 'base64'));
  return target;
});
ipcMain.handle('storage:readMediaDataUrl', (_event, filePath) => {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const bytes = fs.readFileSync(filePath);
  return `data:image/jpeg;base64,${bytes.toString('base64')}`;
});
ipcMain.handle('storage:deleteFile', (_event, relativePath) => {
  const target = resolveSafePath(relativePath);
  if (fs.existsSync(target)) fs.unlinkSync(target);
  return true;
});

// Canon EDSDK Camera IPC
ipcMain.handle('camera:initialize', () => sendCameraCommand('initialize'));
ipcMain.handle('camera:discover', () => sendCameraCommand('discover'));
ipcMain.handle('camera:connect', (_event, deviceId) =>
  sendCameraCommand('connect', { deviceId: String(deviceId ?? '0') })
);
ipcMain.handle('camera:disconnect', () => sendCameraCommand('disconnect'));
ipcMain.handle('camera:getStatus', () =>
  cameraProcess ? sendCameraCommand('getStatus') : cameraStatus
);
ipcMain.handle('camera:startLiveView', () => sendCameraCommand('startLiveView'));
ipcMain.handle('camera:stopLiveView', () => sendCameraCommand('stopLiveView'));
ipcMain.handle('camera:capturePhoto', async () => {
  const result = await sendCameraCommand('capturePhoto');
  if (result?.filePath && fs.existsSync(result.filePath)) {
    const bytes = fs.readFileSync(result.filePath);
    return {
      ...result,
      dataUrl: `data:image/jpeg;base64,${bytes.toString('base64')}`,
    };
  }
  return result;
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (cameraProcess) {
    cameraProcess.kill();
    cameraProcess = null;
  }
  if (process.platform !== 'darwin') app.quit();
});
