const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('wenjiAI', {
  chat: (payload) => ipcRenderer.invoke('ai-chat', payload)
});

// v0.5 窗口控制：全屏独占 / 退出全屏 / 查询全屏状态
contextBridge.exposeInMainWorld('wenjiWin', {
  fullscreen: () => ipcRenderer.invoke('win-fullscreen'),
  isFullscreen: () => ipcRenderer.invoke('win-is-fullscreen'),
  // v0.6 标题栏配主题色：dark 传 true
  titlebar: (dark) => ipcRenderer.invoke('win-titlebar', !!dark)
});
