const { app, BrowserWindow, shell, ipcMain } = require('electron');
const path = require('path');

// Если запущено через `npm run electron:dev`, Vite уже поднят на 5173
const DEV_URL = process.env.VITE_DEV_SERVER_URL;

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: 'ScheduleSPbSTU',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  // Внешние ссылки открываем в браузере, а не в окне приложения
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // Возвращаем фокус клавиатуры окну (баг Electron на Windows после alert/confirm)
  const refocus = () => {
    if (win.isDestroyed()) return;
    win.blur();
    win.focus();
    win.webContents.focus();
  };
  ipcMain.on('refocus', refocus);
  win.webContents.on('did-finish-load', () => win.webContents.focus());

  if (DEV_URL) {
    win.loadURL(DEV_URL);
  } else {
    win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

if (!app.requestSingleInstanceLock()) app.quit();

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
