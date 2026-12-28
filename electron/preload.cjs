const { contextBridge, ipcRenderer, webUtils } = require('electron')

contextBridge.exposeInMainWorld('mindDesktop', {
  engine: 'chromium',
  notify: (title, body) => ipcRenderer.send('mind:notify', { title, body }),
  syncTheme: (theme) => ipcRenderer.send('mind:theme-change', { theme }),
  openMain: () => ipcRenderer.send('mind:open-main'),
  ai: {
    detectAgent: (vendor, customPath) => ipcRenderer.invoke('mind:ai:detect-agent', { vendor, customPath }),
    listAgyModels: (customPath) => ipcRenderer.invoke('mind:ai:list-agy-models', customPath),
    getAgyUsage: (customPath) => ipcRenderer.invoke('mind:ai:get-agy-usage', customPath),
    pickDirectory: (defaultPath) => ipcRenderer.invoke('mind:ai:pick-directory', defaultPath),
    pickFiles: (defaultPath) => ipcRenderer.invoke('mind:ai:pick-files', defaultPath),
    triggerVoiceInput: () => ipcRenderer.invoke('mind:ai:trigger-voice-input'),
    warmupAgent: (payload) => ipcRenderer.invoke('mind:ai:warmup-agent', payload),
    startAgent: (payload) => ipcRenderer.invoke('mind:ai:start-agent', payload),
    abortAgent: (requestId) => ipcRenderer.invoke('mind:ai:abort-agent', requestId),
    onAgentEvent: (handler) => {
      const listener = (_event, data) => handler(data)
      ipcRenderer.on('mind:ai:agent-event', listener)
      return () => ipcRenderer.removeListener('mind:ai:agent-event', listener)
    },
  },
  obsidian: {
    detect: (customCliPath) => ipcRenderer.invoke('mind:obsidian:detect', customCliPath),
    listFolders: (vaultPath) => ipcRenderer.invoke('mind:obsidian:list-folders', vaultPath),
    browseDir: (relPath) => ipcRenderer.invoke('mind:obsidian:browse-dir', relPath),
    open: (payload) => ipcRenderer.invoke('mind:obsidian:open', payload),
  },
  zotero: {
    detect: (customMcpCommand) => ipcRenderer.invoke('mind:zotero:detect', customMcpCommand),
    syncMcp: (payload) => ipcRenderer.invoke('mind:zotero:sync-mcp', payload),
    open: (payload) => ipcRenderer.invoke('mind:zotero:open', payload),
  },
  neoread: {
    detect: (customCliPath) => ipcRenderer.invoke('mind:neoread:detect', customCliPath),
    open: () => ipcRenderer.invoke('mind:neoread:open'),
  },
  browser: {
    detect: (payload) => ipcRenderer.invoke('mind:browser:detect', payload),
    syncMcp: (payload) => ipcRenderer.invoke('mind:browser:sync-mcp', payload),
    launchDebug: (payload) => ipcRenderer.invoke('mind:browser:launch-debug', payload),
  },
  social: {
    detect: (payload) => ipcRenderer.invoke('mind:social:detect', payload),
    open: (payload) => ipcRenderer.invoke('mind:social:open', payload),
  },
  office: {
    detect: (customCliPath) => ipcRenderer.invoke('mind:office:detect', customCliPath),
  },
  computer: {
    detect: (customCliPath) => ipcRenderer.invoke('mind:computer:detect', customCliPath),
    setHotkey: (payload) => ipcRenderer.invoke('mind:computer:set-hotkey', payload),
    onQuickSummon: (handler) => {
      const listener = (_event, data) => handler(data)
      ipcRenderer.on('mind:computer:quick-summon', listener)
      return () => ipcRenderer.removeListener('mind:computer:quick-summon', listener)
    },
  },
  skills: {
    scanLocal: () => ipcRenderer.invoke('mind:skills:scan-local'),
    openDir: () => ipcRenderer.invoke('mind:skills:open-dir'),
  },
  canvas: {
    saveFile: (payload) => ipcRenderer.invoke('mind:canvas:save-file', payload),
    deleteFile: (payload) => ipcRenderer.invoke('mind:canvas:delete-file', payload),
    renameFolder: (payload) => ipcRenderer.invoke('mind:canvas:rename-folder', payload),
    deleteFolder: (payload) => ipcRenderer.invoke('mind:canvas:delete-folder', payload),
    syncAll: (payload) => ipcRenderer.invoke('mind:canvas:sync-all', payload),
    openDir: (folderName) => ipcRenderer.invoke('mind:canvas:open-dir', folderName),
    listFiles: (folderName) => ipcRenderer.invoke('mind:canvas:list-files', folderName),
    importFiles: (payload) => ipcRenderer.invoke('mind:canvas:import-files', payload),
    importCanvasAttachment: (payload) => ipcRenderer.invoke('mind:canvas:import-canvas-attachment', payload),
    openFile: (filePath) => ipcRenderer.invoke('mind:canvas:open-file', filePath),
    revealFile: (filePath) => ipcRenderer.invoke('mind:canvas:reveal-file', filePath),
    deleteLocalFile: (filePath) => ipcRenderer.invoke('mind:canvas:delete-local-file', filePath),
  },
  notebook: {
    pickAndParseFiles: (defaultPath) => ipcRenderer.invoke('mind:notebook:pick-and-parse-files', defaultPath),
    parseFilePaths: (filePaths) => ipcRenderer.invoke('mind:notebook:parse-file-paths', filePaths),
    fetchUrl: (url) => ipcRenderer.invoke('mind:notebook:fetch-url', url),
    getPathForFile: (file) => {
      try {
        return webUtils.getPathForFile(file) || ''
      } catch {
        return ''
      }
    },
  },
})
