import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('vnePlayer', {
  quit: () => ipcRenderer.invoke('vne:quit'),
  setFullscreen: (v: boolean) => ipcRenderer.invoke('vne:fullscreen', v),
});

// Steam bridge (1.6): only when the main process found steamworks.js.
try {
  if (ipcRenderer.sendSync('vne:steam?')) {
    contextBridge.exposeInMainWorld('vneSteam', { unlockAchievement: (name: string) => ipcRenderer.invoke('vne:steam:achievement', name) });
  }
} catch { /* no Steam */ }
