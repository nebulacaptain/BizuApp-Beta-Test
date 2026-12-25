const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('bizuDesktop', {
  isDesktop: true,
  getTxtDbPath: () => ipcRenderer.invoke('bizu:getTxtDbPath'),
  readTxtDb: () => ipcRenderer.invoke('bizu:readTxtDb'),
  writeTxtDb: (content) => ipcRenderer.invoke('bizu:writeTxtDb', content),
  openTxtInNotepad: () => ipcRenderer.invoke('bizu:openTxtInNotepad'),
  listPrinters: () => ipcRenderer.invoke('bizu:listPrinters'),
  silentPrint: (deviceName) => ipcRenderer.invoke('bizu:silentPrint', deviceName),
  printEscPosTcp: (params) => ipcRenderer.invoke('bizu:printEscPosTcp', params),
  printEscPosRaw: (params) => ipcRenderer.invoke('bizu:printEscPosRaw', params),
  openCashDrawer: (params) => ipcRenderer.invoke('bizu:openCashDrawer', params),
  getAppVersion: () => ipcRenderer.invoke('bizu:getAppVersion'),
  getLiveUrl: () => ipcRenderer.invoke('bizu:getLiveUrl'),
  reloadClean: () => ipcRenderer.invoke('bizu:reloadClean'),
});
