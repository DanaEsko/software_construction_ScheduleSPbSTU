const { contextBridge, ipcRenderer } = require('electron');

// Позволяет странице вернуть фокус окну (после alert/confirm в Windows поля ввода «замерзают»)
contextBridge.exposeInMainWorld('electronAPI', {
  refocus: () => ipcRenderer.send('refocus'),
});
