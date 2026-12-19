const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  ipcMain,
  nativeImage,
  nativeTheme,
  net,
  protocol,
  shell,
} = require('electron')

const APP_HOST = 'app'
const PROTOCOL_SCHEME = 'mind'
const startInBackground = process.argv.includes('--background')

// 独立 Chromium 用户数据目录（不碰旧版 DesktopData，完整保留历史数据）
const localAppData = process.env.LOCALAPPDATA || app.getPath('appData')
const userDataDir = path.join(localAppData, 'Mind', 'ChromiumData')
app.setPath('userData', userDataDir)
app.setName('Mind')
if (process.platform === 'win32') {
  app.setAppUserModelId('Mind.Desktop.Chromium')
}

// 注册自定义安全协议 mind://app/，让 localStorage / IndexedDB / Supabase 请求保持稳定同源
protocol.registerSchemesAsPrivileged([
  {
    scheme: PROTOCOL_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
])

let mainWindow = null
let tray = null
let allowExit = false
let currentTheme = 'dark'

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
}

function getIconPath() {
  const candidates = [
    path.join(__dirname, '..', 'desktop', 'mind.ico'),
    path.join(process.resourcesPath || '', 'app', 'desktop', 'mind.ico'),
  ]
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p
  }
  return undefined
}

function getDistDir() {
  return path.join(__dirname, '..', 'dist')
}

function applyWindowTheme(theme) {
  currentTheme = theme === 'light' ? 'light' : 'dark'
  const isDark = currentTheme === 'dark'
  nativeTheme.themeSource = isDark ? 'dark' : 'light'

  if (!mainWindow || mainWindow.isDestroyed()) return
  try {
    if (isDark) {
      mainWindow.setBackgroundColor('#00000000')
      if (typeof mainWindow.setBackgroundMaterial === 'function') {
        mainWindow.setBackgroundMaterial('acrylic')
      }
    } else {
      if (typeof mainWindow.setBackgroundMaterial === 'function') {
        mainWindow.setBackgroundMaterial('none')
      }
      mainWindow.setBackgroundColor('#ffffff')
    }
  } catch {
    // Fallback safely on older Windows builds that do not support Win11 acrylic
  }
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow(false)
    return
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore()
  }
  mainWindow.show()
  if (!mainWindow.isMaximized()) {
    mainWindow.maximize()
  }
  applyWindowTheme(currentTheme)
  mainWindow.focus()
}

function setupTray() {
  if (tray) return
  const iconPath = getIconPath()
  const trayIcon = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty()
  tray = new Tray(trayIcon)
  tray.setToolTip('Mind')

  const buildMenu = () => {
    const loginSettings = app.getLoginItemSettings({ args: ['--background'] })
    return Menu.buildFromTemplate([
      {
        label: '打开 Mind',
        click: () => showMainWindow(),
      },
      {
        label: '开机自启动（后台运行）',
        type: 'checkbox',
        checked: Boolean(loginSettings.openAtLogin),
        click: (menuItem) => {
          app.setLoginItemSettings({
            openAtLogin: menuItem.checked,
            args: ['--background'],
          })
          tray.setContextMenu(buildMenu())
        },
      },
      { type: 'separator' },
      {
        label: '退出 Mind',
        click: () => {
          allowExit = true
          app.quit()
        },
      },
    ])
  }

  tray.setContextMenu(buildMenu())
  tray.on('click', () => showMainWindow())
  tray.on('double-click', () => showMainWindow())
}

function createMainWindow(hidden) {
  const iconPath = getIconPath()
  mainWindow = new BrowserWindow({
    title: 'Mind',
    width: 1440,
    height: 940,
    minWidth: 960,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    icon: iconPath,
    backgroundColor: '#00000000',
    backgroundMaterial: 'acrylic',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  Menu.setApplicationMenu(null)

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      event.preventDefault()
      void shell.openExternal(url)
    }
  })

  mainWindow.on('close', (event) => {
    if (allowExit) return
    event.preventDefault()
    mainWindow.hide()
  })

  mainWindow.once('ready-to-show', () => {
    applyWindowTheme(currentTheme)
    if (!hidden) {
      mainWindow.maximize()
      mainWindow.show()
    }
  })

  const devUrl = process.env.MIND_DEV_URL
  if (devUrl) {
    void mainWindow.loadURL(devUrl)
  } else {
    void mainWindow.loadURL(`${PROTOCOL_SCHEME}://${APP_HOST}/index.html`)
  }
}

app.on('second-instance', () => {
  showMainWindow()
})

app.on('before-quit', () => {
  allowExit = true
})

app.whenReady().then(() => {
  const distDir = getDistDir()
  protocol.handle(PROTOCOL_SCHEME, (request) => {
    const url = new URL(request.url)
    let relPath = decodeURIComponent(url.pathname || '/index.html')
    if (relPath === '/' || relPath === '') relPath = '/index.html'
    const safeRel = path.normalize(relPath).replace(/^([/\\])+/, '')
    let fullPath = path.join(distDir, safeRel)
    if (!fullPath.startsWith(distDir) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
      fullPath = path.join(distDir, 'index.html')
    }
    return net.fetch(pathToFileURL(fullPath).toString())
  })

  ipcMain.on('mind:notify', (_event, payload) => {
    const title = payload && typeof payload.title === 'string' && payload.title.trim() ? payload.title : 'Mind 提醒'
    const body = payload && typeof payload.body === 'string' && payload.body.trim() ? payload.body : '您有一条新的提醒通知'
    const iconPath = getIconPath()
    if (Notification.isSupported()) {
      const notification = new Notification({
        title,
        body,
        icon: iconPath,
      })
      notification.on('click', () => showMainWindow())
      notification.show()
    }
  })

  ipcMain.on('mind:theme-change', (_event, payload) => {
    const theme = payload && payload.theme === 'light' ? 'light' : 'dark'
    applyWindowTheme(theme)
  })

  ipcMain.on('mind:open-main', () => {
    showMainWindow()
  })

  setupTray()
  createMainWindow(startInBackground)
})
