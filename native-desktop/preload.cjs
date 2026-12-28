const { contextBridge, ipcRenderer } = require('electron');

const desktopApi = {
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
  checkGithubUpdate: () => ipcRenderer.invoke('bizu:checkGithubUpdate'),
  openUpdateDownload: (url) => ipcRenderer.invoke('bizu:openUpdateDownload', url),
  downloadAndInstallUpdate: (params) => ipcRenderer.invoke('bizu:downloadAndInstallUpdate', params),
  cancelUpdateDownload: () => ipcRenderer.invoke('bizu:cancelUpdateDownload'),
  onUpdateDownloadProgress: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => {
      try {
        callback(payload);
      } catch {
        // ignore listener errors
      }
    };
    ipcRenderer.on('bizu:updateDownloadProgress', handler);
    return () => {
      ipcRenderer.removeListener('bizu:updateDownloadProgress', handler);
    };
  },
};

contextBridge.exposeInMainWorld('posdataDesktop', desktopApi);
// Backward-compatible alias for older renderer references
contextBridge.exposeInMainWorld('bizuDesktop', desktopApi);
