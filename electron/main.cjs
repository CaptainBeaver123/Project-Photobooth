const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

let mainWindow = null;
let bridgeProcess = null;
let bridgeStatus = { running: false, error: null };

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

function startCanonBridge() {
  if (process.platform !== 'win32') {
    bridgeStatus = { running: false, error: 'Canon EDSDK bridge requires Windows.' };
    return;
  }
  if (bridgeProcess) return;

  const bridgeDir = app.isPackaged
    ? path.join(process.resourcesPath, 'bridge-windows')
    : path.join(__dirname, '..', 'bridge-windows');

  const exePath = path.join(bridgeDir, 'PhotoboothAndra.CanonBridge.exe');
  const csprojPath = path.join(bridgeDir, 'PhotoboothAndra.CanonBridge.csproj');

  try {
    if (fs.existsSync(exePath)) {
      bridgeProcess = spawn(exePath, [], { cwd: bridgeDir, windowsHide: true });
    } else if (fs.existsSync(csprojPath)) {
      bridgeProcess = spawn('dotnet', ['run', '-c', 'Release'], {
        cwd: bridgeDir,
        windowsHide: true,
      });
    } else {
      bridgeStatus = { running: false, error: 'Canon bridge files not found.' };
      return;
    }

    bridgeStatus = { running: true, error: null };
    bridgeProcess.on('exit', (code) => {
      bridgeProcess = null;
      bridgeStatus = { running: false, error: `Bridge exited with code ${code}` };
    });
    bridgeProcess.on('error', (err) => {
      bridgeProcess = null;
      bridgeStatus = { running: false, error: err.message };
    });
  } catch (err) {
    bridgeStatus = { running: false, error: err.message };
  }
}

function createWindow() {
  ensureAppDirectories();

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'Photobooth by Andra',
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

// Secure IPC Handlers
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
  const raw = fs.readFileSync(target, 'utf-8');
  return JSON.parse(raw);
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

ipcMain.handle('storage:readMediaPath', (_event, relativePath) => {
  const target = resolveSafePath(relativePath);
  return fs.existsSync(target) ? target : null;
});

ipcMain.handle('storage:deleteFile', (_event, relativePath) => {
  const target = resolveSafePath(relativePath);
  if (fs.existsSync(target)) {
    fs.unlinkSync(target);
  }
  return true;
});

ipcMain.handle('bridge:status', () => bridgeStatus);
ipcMain.handle('bridge:restart', () => {
  if (bridgeProcess) {
    bridgeProcess.kill();
    bridgeProcess = null;
  }
  startCanonBridge();
  return bridgeStatus;
});

app.whenReady().then(() => {
  startCanonBridge();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (bridgeProcess) {
    bridgeProcess.kill();
    bridgeProcess = null;
  }
  if (process.platform !== 'darwin') app.quit();
});
