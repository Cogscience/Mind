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
    detectGeminiCli: (customPath) => ipcRenderer.invoke('mind:ai:detect-gemini-cli', customPath),
    listGeminiCliModels: (customPath) => ipcRenderer.invoke('mind:ai:list-gemini-cli-models', customPath),
    loginGeminiCli: (customPath) => ipcRenderer.invoke('mind:ai:login-gemini-cli', customPath),
    startGeminiCli: (payload) => ipcRenderer.invoke('mind:ai:start-gemini-cli', payload),
    abortGeminiCli: (requestId) => ipcRenderer.invoke('mind:ai:abort-gemini-cli', requestId),
    onGeminiCliEvent: (handler) => {
      const listener = (_event, data) => handler(data)
      ipcRenderer.on('mind:ai:gemini-cli-event', listener)
      return () => ipcRenderer.removeListener('mind:ai:gemini-cli-event', listener)
    },
  },
})
