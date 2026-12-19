const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('mindDesktop', {
  engine: 'chromium',
  notify: (title, body) => ipcRenderer.send('mind:notify', { title, body }),
  syncTheme: (theme) => ipcRenderer.send('mind:theme-change', { theme }),
  openMain: () => ipcRenderer.send('mind:open-main'),
  ai: {
    detectAgy: (customPath) => ipcRenderer.invoke('mind:ai:detect-agy', customPath),
    listAgyModels: (customPath) => ipcRenderer.invoke('mind:ai:list-agy-models', customPath),
    pickDirectory: (defaultPath) => ipcRenderer.invoke('mind:ai:pick-directory', defaultPath),
    startAgy: (payload) => ipcRenderer.invoke('mind:ai:start-agy', payload),
    abortAgy: (requestId) => ipcRenderer.invoke('mind:ai:abort-agy', requestId),
    onAgyEvent: (handler) => {
      const listener = (_event, data) => handler(data)
      ipcRenderer.on('mind:ai:agy-event', listener)
      return () => ipcRenderer.removeListener('mind:ai:agy-event', listener)
    },
  },
})
