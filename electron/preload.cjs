const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('mindDesktop', {
  engine: 'chromium',
  notify: (title, body) => ipcRenderer.send('mind:notify', { title, body }),
  syncTheme: (theme) => ipcRenderer.send('mind:theme-change', { theme }),
  openMain: () => ipcRenderer.send('mind:open-main'),
})
