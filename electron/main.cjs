const fs = require('node:fs')
const path = require('node:path')
const { spawn, execFile } = require('node:child_process')
const { pathToFileURL } = require('node:url')
const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  Tray,
  dialog,
  globalShortcut,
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
const activeAgentProcesses = new Map()

function resolveAgentExecutable(vendor, customPath) {
  const trimmed = typeof customPath === 'string' ? customPath.trim() : ''
  if (trimmed) return trimmed

  const localAppData = process.env.LOCALAPPDATA || ''
  const appData = process.env.APPDATA || ''
  const userProfile = process.env.USERPROFILE || process.env.HOME || ''

  if (vendor === 'antigravity') {
    const candidates = [
      path.join(localAppData, 'agy', 'bin', 'agy.exe'),
      path.join(userProfile, 'AppData', 'Local', 'agy', 'bin', 'agy.exe'),
      path.join(localAppData, 'Programs', 'agy', 'agy.exe'),
    ]
    for (const c of candidates) {
      if (c && fs.existsSync(c)) return c
    }
    return 'agy'
  }

  if (vendor === 'claude') {
    const candidates = [
      path.join(userProfile, '.local', 'bin', 'claude.exe'),
      path.join(appData, 'npm', 'claude.cmd'),
      path.join(userProfile, 'AppData', 'Roaming', 'npm', 'claude.cmd'),
      path.join(localAppData, 'Programs', 'claude', 'claude.exe'),
    ]
    for (const c of candidates) {
      if (c && fs.existsSync(c)) return c
    }
    return process.platform === 'win32' ? 'claude.cmd' : 'claude'
  }

  if (vendor === 'codex') {
    const candidates = [
      path.join(appData, 'npm', 'codex.cmd'),
      path.join(userProfile, 'AppData', 'Roaming', 'npm', 'codex.cmd'),
      path.join(userProfile, '.local', 'bin', 'codex.exe'),
    ]
    for (const c of candidates) {
      if (c && fs.existsSync(c)) return c
    }
    return process.platform === 'win32' ? 'codex.cmd' : 'codex'
  }

  return trimmed
}

function detectObsidianInstallation(customCliPath) {
  const appData = process.env.APPDATA || ''
  const localAppData = process.env.LOCALAPPDATA || ''
  const userProfile = process.env.USERPROFILE || process.env.HOME || ''

  // 1. 从 %APPDATA%\obsidian\obsidian.json 自动读取所有 Obsidian 仓库
  const vaults = []
  const obsJsonPath = path.join(appData, 'obsidian', 'obsidian.json')
  if (appData && fs.existsSync(obsJsonPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(obsJsonPath, 'utf8'))
      if (parsed && parsed.vaults && typeof parsed.vaults === 'object') {
        for (const [id, info] of Object.entries(parsed.vaults)) {
          if (info && typeof info.path === 'string' && info.path.trim()) {
            const p = info.path.trim()
            vaults.push({
              id,
              name: path.basename(p),
              path: p,
              open: Boolean(info.open),
              exists: fs.existsSync(p),
            })
          }
        }
      }
    } catch {
      // ignore malformed json
    }
  }
  vaults.sort((a, b) => Number(b.open) - Number(a.open))

  // 2. 自动检测 Obsidian 官方 CLI (Obsidian.com) 与主程序 (Obsidian.exe)
  let cliPath = typeof customCliPath === 'string' && customCliPath.trim() ? customCliPath.trim() : ''
  if (!cliPath) {
    const cliCandidates = [
      'E:\\software\\Obsidian\\Obsidian.com',
      path.join(localAppData, 'Obsidian', 'Obsidian.com'),
      path.join(localAppData, 'Programs', 'obsidian', 'Obsidian.com'),
      path.join(userProfile, 'AppData', 'Local', 'Obsidian', 'Obsidian.com'),
      'C:\\Program Files\\Obsidian\\Obsidian.com',
    ]
    for (const c of cliCandidates) {
      if (c && fs.existsSync(c)) {
        cliPath = c
        break
      }
    }
  }

  let exePath = ''
  const exeCandidates = [
    cliPath ? cliPath.replace(/\.com$/i, '.exe') : '',
    'E:\\software\\Obsidian\\Obsidian.exe',
    path.join(localAppData, 'Obsidian', 'Obsidian.exe'),
    path.join(localAppData, 'Programs', 'obsidian', 'Obsidian.exe'),
    'C:\\Program Files\\Obsidian\\Obsidian.exe',
  ]
  for (const c of exeCandidates) {
    if (c && fs.existsSync(c)) {
      exePath = c
      break
    }
  }

  // 读取首选仓库的顶层文件夹列表（供注入给 Agent）
  const primaryVault = vaults.find((v) => v.exists) || vaults[0]
  let topFolders = []
  if (primaryVault && fs.existsSync(primaryVault.path)) {
    try {
      topFolders = fs
        .readdirSync(primaryVault.path, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
        .map((d) => d.name)
        .slice(0, 20)
    } catch {
      // ignore
    }
  }

  return {
    vaults,
    cliPath,
    cliExists: Boolean(cliPath && fs.existsSync(cliPath)),
    exePath,
    topFolders,
  }
}

function splitArgString(raw) {
  if (!raw || typeof raw !== 'string') return []
  const args = []
  let current = ''
  let quote = ''
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]
    if (quote) {
      if (ch === quote) quote = ''
      else current += ch
    } else if (ch === '"' || ch === "'") {
      quote = ch
    } else if (/\s/.test(ch)) {
      if (current) {
        args.push(current)
        current = ''
      }
    } else {
      current += ch
    }
  }
  if (current) args.push(current)
  return args
}

function killProcessTree(child) {
  if (!child || child.killed) return
  try {
    if (process.platform === 'win32' && child.pid) {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    } else {
      child.kill('SIGTERM')
    }
  } catch {
    try {
      child.kill()
    } catch {
      // ignore
    }
  }
}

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

app.on('will-quit', () => {
  try {
    globalShortcut.unregisterAll()
  } catch {
    // ignore
  }
})

app.on('before-quit', () => {
  allowExit = true
  for (const child of activeAgentProcesses.values()) {
    killProcessTree(child)
  }
  activeAgentProcesses.clear()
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

  ipcMain.handle('mind:ai:detect-agent', async (_event, payload) => {
    const vendor = typeof payload?.vendor === 'string' ? payload.vendor : 'antigravity'
    const exe = resolveAgentExecutable(vendor, payload?.customPath)
    if (!exe) {
      return { ok: false, path: '', message: '请先填写自定义 Agent 的可执行文件路径或命令名' }
    }
    const useShell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(exe)
    const testFlag = vendor === 'antigravity' ? '--help' : '--version'
    return await new Promise((resolve) => {
      execFile(exe, [testFlag], { windowsHide: true, timeout: 10000, shell: useShell }, (err, stdout) => {
        if (err) {
          resolve({
            ok: false,
            path: exe,
            message: `未检测到可用的 ${vendor} CLI（${exe}）：${err.message}`,
          })
          return
        }
        const ver = vendor === 'antigravity' ? '' : String(stdout || '').trim().split(/\r?\n/)[0]
        resolve({
          ok: true,
          path: exe,
          message: ver ? `已检测到 ${exe}（${ver}）` : `已检测到可用 CLI：${exe}`,
        })
      })
    })
  })

  ipcMain.handle('mind:ai:list-agy-models', async (_event, customPath) => {
    const exe = resolveAgentExecutable('antigravity', customPath)
    return await new Promise((resolve) => {
      execFile(exe, ['models'], { windowsHide: true, timeout: 20000 }, (err, stdout, stderr) => {
        if (err) {
          resolve({
            ok: false,
            models: [],
            error: stderr?.trim() || err.message || '获取 Antigravity 模型列表失败',
          })
          return
        }
        const models = []
        for (const rawLine of String(stdout || '').split(/\r?\n/)) {
          const line = rawLine.trim()
          if (!line || line.startsWith('Fetching ')) continue
          const parts = line.split('\t')
          if (parts.length >= 2) {
            models.push({ id: parts[0].trim(), label: parts.slice(1).join(' ').trim() })
          }
        }
        resolve({ ok: true, models })
      })
    })
  })

  ipcMain.handle('mind:ai:get-agy-usage', async (_event, customPath) => {
    const exe = resolveAgentExecutable('antigravity', customPath)
    return await new Promise((resolve) => {
      execFile(exe, ['usage'], { windowsHide: true, timeout: 15000 }, (err, stdout, stderr) => {
        if (err) {
          resolve({
            ok: false,
            items: [],
            error: stderr?.trim() || err.message || '获取 Antigravity 额度失败',
          })
          return
        }
        const items = []
        for (const rawLine of String(stdout || '').split(/\r?\n/)) {
          const line = rawLine.trim()
          if (!line) continue
          const parts = line.split('\t')
          if (parts.length >= 3) {
            const group = parts[0].trim()
            const metric = parts[1].trim()
            const percentStr = parts[2].trim()
            const resetAt = (parts[3] || '').trim()
            const pctMatch = percentStr.match(/(\d+(?:\.\d+)?)/)
            const percent = pctMatch ? Number(pctMatch[1]) : null
            items.push({ group, metric, percentStr, percent, resetAt })
          }
        }
        resolve({ ok: true, items })
      })
    })
  })

  ipcMain.handle('mind:ai:pick-directory', async (_event, defaultPath) => {
    const options = {
      title: '选择 Agent 工作区',
      properties: ['openDirectory'],
    }
    if (defaultPath && typeof defaultPath === 'string' && fs.existsSync(defaultPath)) {
      options.defaultPath = defaultPath
    }
    const result = await dialog.showOpenDialog(mainWindow || undefined, options)
    if (result.canceled || !result.filePaths.length) return null
    return result.filePaths[0]
  })

  ipcMain.handle('mind:ai:pick-files', async (_event, defaultPath) => {
    const options = {
      title: '添加文件或图片到对话',
      properties: ['openFile', 'multiSelections'],
    }
    if (defaultPath && typeof defaultPath === 'string' && fs.existsSync(defaultPath)) {
      options.defaultPath = defaultPath
    }
    const result = await dialog.showOpenDialog(mainWindow || undefined, options)
    if (result.canceled || !result.filePaths.length) return []

    const imageExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'])
    const textExts = new Set(['.txt', '.md', '.json', '.csv', '.ts', '.tsx', '.js', '.jsx', '.py', '.m', '.html', '.css', '.yml', '.yaml', '.xml', '.log'])

    return result.filePaths.map((filePath) => {
      const name = path.basename(filePath)
      const ext = path.extname(filePath).toLowerCase()
      const isImage = imageExts.has(ext)
      let previewDataUrl = ''
      let textContent = ''
      try {
        const stat = fs.statSync(filePath)
        if (isImage && stat.size <= 8 * 1024 * 1024) {
          const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : ext === '.gif' ? 'image/gif' : 'image/png'
          previewDataUrl = `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`
        } else if (textExts.has(ext) && stat.size <= 256 * 1024) {
          textContent = fs.readFileSync(filePath, 'utf8').slice(0, 12000)
        }
      } catch {
        // ignore read error
      }
      return { path: filePath, name, isImage, previewDataUrl, textContent }
    })
  })

  // ---------------- Antigravity 常驻预热进程池（免除每轮冷启动 4~6 秒延迟） ----------------
  let warmAgyWorker = null

  function destroyWarmAgyWorker() {
    if (!warmAgyWorker) return
    const w = warmAgyWorker
    warmAgyWorker = null
    if (w.idleTimer) clearTimeout(w.idleTimer)
    try {
      killProcessTree(w.child)
    } catch {
      // ignore
    }
  }

  function resetWarmAgyIdleTimer(worker) {
    if (worker.idleTimer) clearTimeout(worker.idleTimer)
    worker.idleTimer = setTimeout(() => {
      if (warmAgyWorker === worker && !worker.activeTurn) {
        destroyWarmAgyWorker()
      }
    }, 15 * 60 * 1000)
  }

  function spawnWarmAgyWorker({ exe, model, cwd, perm, extraDirs, convId }) {
    destroyWarmAgyWorker()
    const key = JSON.stringify({ exe, model, cwd, perm, extraDirs })
    const args = ['--input-format', 'stream-json', '--output-format', 'stream-json']
    if (model) args.push('--model', model)
    if (convId) args.push('--conversation', convId)
    for (const dir of extraDirs) {
      args.push('--add-dir', dir)
    }
    if (perm === 'bypass') args.push('--dangerously-skip-permissions')
    else if (perm === 'auto' || perm === 'accept-edits' || perm === 'plan') args.push('--mode', perm)

    const useShell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(exe)
    const child = spawn(exe, args, {
      cwd,
      env: { ...process.env },
      windowsHide: true,
      shell: useShell,
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    const worker = {
      key,
      child,
      conversationId: convId || '',
      hasUsedTurn: Boolean(convId),
      ready: false,
      activeTurn: null,
      stdoutBuf: '',
      stderrBuf: '',
      idleTimer: null,
    }

    const handleAgyLine = (line) => {
      const trimmed = line.trim()
      if (!trimmed || !trimmed.startsWith('{')) return
      try {
        const obj = JSON.parse(trimmed)
        const cid =
          obj.conversation_id ||
          obj.init?.conversation_id ||
          obj.step_update?.conversation_id ||
          obj.result?.conversation_id ||
          worker.conversationId
        if (cid) worker.conversationId = cid

        if (obj.event === 'init') {
          worker.ready = true
          if (worker.activeTurn) {
            worker.activeTurn.sendEvent({
              type: 'init',
              conversationId: worker.conversationId,
              model: obj.init?.model,
            })
          }
          return
        }

        const turn = worker.activeTurn
        if (!turn) return

        if (obj.event === 'step_update' && obj.step_update) {
          const su = obj.step_update
          if (su.step_type === 'agent_response') {
            const delta =
              typeof su.text_delta === 'string' && su.text_delta.length > 0
                ? su.text_delta
                : typeof su.text === 'string' && su.text.length > 0
                  ? su.text
                  : ''
            if (delta) {
              turn.emittedDelta = true
              turn.sendEvent({ type: 'delta', text: delta, conversationId: worker.conversationId })
            }
            return
          }
          if (su.step_type === 'thought' || su.thought_delta) {
            turn.sendEvent({ type: 'status', text: '正在思考…', conversationId: worker.conversationId })
            return
          }
          if (su.step_type && su.step_type !== 'user_input' && su.step_type !== 'agent_response') {
            turn.sendEvent({
              type: 'status',
              text: `执行步骤：${su.tool_name || su.step_type}`,
              conversationId: worker.conversationId,
            })
          }
          return
        }

        if (obj.event === 'result' && obj.result) {
          const respText = typeof obj.result.response === 'string' ? obj.result.response : ''
          if (!turn.emittedDelta && respText) {
            turn.emittedDelta = true
            turn.sendEvent({ type: 'delta', text: respText, conversationId: worker.conversationId })
          }
          if (obj.result.error) {
            turn.sendEvent({ type: 'error', error: obj.result.error, conversationId: worker.conversationId })
          } else if (!turn.emittedDelta) {
            // 防止工具执行后出现空白气泡
            turn.emittedDelta = true
            turn.sendEvent({ type: 'delta', text: '已完成执行。', conversationId: worker.conversationId })
          }
          turn.sendEvent({
            type: 'result',
            conversationId: worker.conversationId,
            response: '',
            status: obj.result.status || 'SUCCESS',
            error: obj.result.error || undefined,
          })
          turn.sendEvent({ type: 'done', exitCode: 0, conversationId: worker.conversationId })
          worker.activeTurn = null
          worker.stderrBuf = ''
          resetWarmAgyIdleTimer(worker)
        }
      } catch {
        // ignore non-JSON lines
      }
    }

    child.stdout.on('data', (chunk) => {
      worker.stdoutBuf += chunk.toString('utf8')
      let idx
      while ((idx = worker.stdoutBuf.indexOf('\n')) !== -1) {
        const line = worker.stdoutBuf.slice(0, idx)
        worker.stdoutBuf = worker.stdoutBuf.slice(idx + 1)
        handleAgyLine(line)
      }
    })

    child.stderr.on('data', (chunk) => {
      worker.stderrBuf += chunk.toString('utf8')
    })

    child.on('error', (err) => {
      const turn = worker.activeTurn
      if (warmAgyWorker === worker) warmAgyWorker = null
      if (worker.idleTimer) clearTimeout(worker.idleTimer)
      if (turn) {
        turn.sendEvent({ type: 'error', error: `启动 Antigravity Agent 失败：${err.message}` })
        turn.sendEvent({ type: 'done', exitCode: -1, conversationId: worker.conversationId })
      }
    })

    child.on('close', (code) => {
      if (worker.stdoutBuf.trim()) handleAgyLine(worker.stdoutBuf)
      const turn = worker.activeTurn
      if (warmAgyWorker === worker) warmAgyWorker = null
      if (worker.idleTimer) clearTimeout(worker.idleTimer)
      if (turn) {
        if (code !== 0 && worker.stderrBuf.trim()) {
          turn.sendEvent({ type: 'error', error: worker.stderrBuf.trim().slice(0, 500) })
        }
        turn.sendEvent({ type: 'done', exitCode: code ?? 0, conversationId: worker.conversationId })
      }
    })

    warmAgyWorker = worker
    resetWarmAgyIdleTimer(worker)
    return worker
  }

  app.on('will-quit', () => {
  try {
    globalShortcut.unregisterAll()
  } catch {
    // ignore
  }
})

app.on('before-quit', () => {
    destroyWarmAgyWorker()
  })

  function getEffectiveExtraDirs(rawDirs) {
    const cliDir = [path.join(process.resourcesPath || '', 'cli'), path.join(__dirname, 'cli')].find(
      (p) => p && fs.existsSync(p),
    )
    const mindDataDir = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'Mind')
    try {
      fs.mkdirSync(mindDataDir, { recursive: true })
    } catch {
      // ignore
    }
    const dirs = Array.isArray(rawDirs)
      ? rawDirs.filter((d) => typeof d === 'string' && d.trim() && fs.existsSync(d.trim())).map((d) => d.trim())
      : []
    for (const extra of [cliDir, mindDataDir]) {
      if (extra && fs.existsSync(extra) && !dirs.includes(extra)) {
        dirs.push(extra)
      }
    }
    return dirs
  }

  ipcMain.handle('mind:ai:warmup-agent', async (_event, payload) => {
    const vendor = typeof payload?.vendor === 'string' ? payload.vendor : 'antigravity'
    if (vendor !== 'antigravity') return { ok: false }
    const exe = resolveAgentExecutable('antigravity', payload?.cliPath)
    if (!exe) return { ok: false }
    const requestedCwd = typeof payload?.cwd === 'string' ? payload.cwd.trim() : ''
    const cwd = requestedCwd && fs.existsSync(requestedCwd) ? requestedCwd : process.cwd()
    const model = typeof payload?.model === 'string' ? payload.model.trim() : ''
    const convId = typeof payload?.conversationId === 'string' ? payload.conversationId.trim() : ''
    const perm = payload?.permissionMode || 'bypass'
    const extraDirs = getEffectiveExtraDirs(payload?.extraDirs)

    const key = JSON.stringify({ exe, model, cwd, perm, extraDirs })
    const alive = warmAgyWorker && !warmAgyWorker.child.killed && warmAgyWorker.child.exitCode === null
    if (alive && warmAgyWorker.key === key && !warmAgyWorker.activeTurn) {
      if ((convId && warmAgyWorker.conversationId === convId) || (!convId && !warmAgyWorker.hasUsedTurn)) {
        return { ok: true, reused: true }
      }
    }
    if (alive && warmAgyWorker.activeTurn) {
      return { ok: true, busy: true }
    }
    try {
      spawnWarmAgyWorker({ exe, model, cwd, perm, extraDirs, convId })
      return { ok: true, warmed: true }
    } catch {
      return { ok: false }
    }
  })

  ipcMain.handle('mind:ai:start-agent', async (event, payload) => {
    const requestId = String(payload?.requestId || '')
    const prompt = String(payload?.prompt || '')
    const vendor = typeof payload?.vendor === 'string' ? payload.vendor : 'antigravity'
    if (!requestId || !prompt.trim()) {
      return { ok: false, error: '请求参数不完整' }
    }

    const exe = resolveAgentExecutable(vendor, payload?.cliPath)
    if (!exe) {
      return { ok: false, error: '请先在「设置 → AI设置」中填写该 Agent 的 CLI 路径' }
    }

    const requestedCwd = typeof payload?.cwd === 'string' ? payload.cwd.trim() : ''
    const cwd = requestedCwd && fs.existsSync(requestedCwd) ? requestedCwd : process.cwd()

    const sendEvent = (data) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('mind:ai:agent-event', { requestId, ...data })
      }
    }

    let args = []
    let pipePromptToStdin = false
    const model = typeof payload?.model === 'string' ? payload.model.trim() : ''
    const convId = typeof payload?.conversationId === 'string' ? payload.conversationId.trim() : ''
    const perm = payload?.permissionMode || 'bypass'
    const extraDirs = getEffectiveExtraDirs(payload?.extraDirs)

    // Antigravity 走常驻 stream-json 预热池：同会话续聊和预热后首轮均跳过冷启动！
    if (vendor === 'antigravity') {
      try {
        const key = JSON.stringify({ exe, model, cwd, perm, extraDirs })
        const alive = warmAgyWorker && !warmAgyWorker.child.killed && warmAgyWorker.child.exitCode === null
        const canReuse =
          alive &&
          warmAgyWorker.key === key &&
          !warmAgyWorker.activeTurn &&
          ((convId && warmAgyWorker.conversationId === convId) || (!convId && !warmAgyWorker.hasUsedTurn))

        const worker = canReuse
          ? warmAgyWorker
          : spawnWarmAgyWorker({ exe, model, cwd, perm, extraDirs, convId })

        worker.hasUsedTurn = true
        worker.activeTurn = { requestId, sendEvent, emittedDelta: false }
        if (worker.ready) {
          sendEvent({ type: 'status', text: '已就绪，正在思考…', conversationId: worker.conversationId })
        }
        worker.child.stdin.write(
          JSON.stringify({ event: 'user', message: { text: prompt, content: prompt } }) + '\n',
          'utf8',
        )
        return { ok: true }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    }

    if (vendor === 'claude') {
      args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages']
      if (model) args.push('--model', model)
      if (convId) args.push('--resume', convId)
      for (const dir of extraDirs) {
        args.push('--add-dir', dir)
      }
      if (perm === 'bypass') args.push('--dangerously-skip-permissions')
      else if (perm === 'accept-edits') args.push('--permission-mode', 'acceptEdits')
      else if (perm === 'plan') args.push('--permission-mode', 'plan')
      pipePromptToStdin = true
    } else if (vendor === 'codex') {
      args = convId ? ['exec', 'resume', convId, '--json'] : ['exec', '--json']
      if (model) args.push('--model', model)
      for (const dir of extraDirs) {
        args.push('--add-dir', dir)
      }
      if (perm === 'bypass' || perm === 'auto' || perm === 'accept-edits') args.push('--full-auto')
      args.push('-')
      pipePromptToStdin = true
    } else {
      // 自定义 CLI Agent
      const templateArgs = splitArgString(payload?.customArgs || '')
      let replaced = false
      args = templateArgs.map((tok) => {
        if (tok.includes('{prompt}')) {
          replaced = true
          return tok.replace(/\{prompt\}/g, prompt)
        }
        return tok
      })
      if (!replaced) {
        pipePromptToStdin = true
      }
    }

    const useShell = process.platform === 'win32' && /\.(cmd|bat)$/i.test(exe)

    try {
      const child = spawn(exe, args, {
        cwd,
        env: { ...process.env },
        windowsHide: true,
        shell: useShell,
        stdio: [pipePromptToStdin ? 'pipe' : 'ignore', 'pipe', 'pipe'],
      })
      activeAgentProcesses.set(requestId, child)

      if (pipePromptToStdin && child.stdin) {
        child.stdin.write(prompt, 'utf8')
        child.stdin.end()
      }

      let stdoutBuf = ''
      let stderrBuf = ''
      let latestConversationId = convId
      let emittedDelta = false

      const processLine = (line) => {
        const trimmed = line.trim()
        if (!trimmed) return

        if (vendor === 'custom') {
          emittedDelta = true
          sendEvent({ type: 'delta', text: line + '\n', conversationId: latestConversationId })
          return
        }

        if (!trimmed.startsWith('{')) return
        try {
          const obj = JSON.parse(trimmed)

          if (vendor === 'antigravity') {
            const cid =
              obj.conversation_id ||
              obj.step_update?.conversation_id ||
              obj.result?.conversation_id ||
              latestConversationId
            if (cid) latestConversationId = cid

            if (obj.event === 'init') {
              sendEvent({ type: 'init', conversationId: latestConversationId, model: obj.init?.model })
              return
            }
            if (obj.event === 'step_update' && obj.step_update) {
              const su = obj.step_update
              if (su.step_type === 'agent_response' && typeof su.text_delta === 'string' && su.text_delta.length > 0) {
                emittedDelta = true
                sendEvent({ type: 'delta', text: su.text_delta, conversationId: latestConversationId })
                return
              }
              if (su.step_type === 'thought' || su.thought_delta) {
                sendEvent({ type: 'status', text: '正在思考…', conversationId: latestConversationId })
                return
              }
              if (su.step_type && su.step_type !== 'user_input' && su.step_type !== 'agent_response') {
                sendEvent({
                  type: 'status',
                  text: `执行步骤：${su.tool_name || su.step_type}`,
                  conversationId: latestConversationId,
                })
              }
              return
            }
            if (obj.event === 'result' && obj.result) {
              sendEvent({
                type: 'result',
                conversationId: latestConversationId,
                response: !emittedDelta && typeof obj.result.response === 'string' ? obj.result.response : '',
                status: obj.result.status || 'SUCCESS',
                error: obj.result.error || undefined,
              })
            }
            return
          }

          if (vendor === 'claude') {
            if (obj.session_id) latestConversationId = obj.session_id
            if (obj.type === 'system' && obj.subtype === 'init') {
              sendEvent({ type: 'init', conversationId: latestConversationId, model: obj.model })
              return
            }
            if (obj.type === 'stream_event' && obj.event) {
              const ev = obj.event
              if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta' && ev.delta.text) {
                emittedDelta = true
                sendEvent({ type: 'delta', text: ev.delta.text, conversationId: latestConversationId })
                return
              }
              if (ev.type === 'content_block_start' && ev.content_block?.type === 'tool_use') {
                sendEvent({
                  type: 'status',
                  text: `正在调用工具：${ev.content_block.name || 'tool'}`,
                  conversationId: latestConversationId,
                })
              }
              return
            }
            if (obj.type === 'assistant' && !emittedDelta && Array.isArray(obj.message?.content)) {
              const texts = obj.message.content
                .filter((b) => b.type === 'text' && typeof b.text === 'string')
                .map((b) => b.text)
                .join('')
              if (texts) {
                emittedDelta = true
                sendEvent({ type: 'delta', text: texts, conversationId: latestConversationId })
              }
              return
            }
            if (obj.type === 'result') {
              sendEvent({
                type: 'result',
                conversationId: latestConversationId,
                response: !emittedDelta && typeof obj.result === 'string' ? obj.result : '',
                error: obj.is_error ? obj.result || 'Claude Code 执行出错' : undefined,
              })
            }
            return
          }

          if (vendor === 'codex') {
            if (obj.thread_id) latestConversationId = obj.thread_id
            if (obj.type === 'thread.started') {
              sendEvent({ type: 'init', conversationId: latestConversationId })
              return
            }
            if (obj.type === 'item.started' && obj.item?.type && obj.item.type !== 'agent_message') {
              sendEvent({ type: 'status', text: `执行步骤：${obj.item.type}`, conversationId: latestConversationId })
              return
            }
            if (obj.type === 'item.completed' && obj.item) {
              const item = obj.item
              if ((item.type === 'agent_message' || item.type === 'message') && typeof item.text === 'string' && item.text) {
                emittedDelta = true
                sendEvent({ type: 'delta', text: item.text, conversationId: latestConversationId })
              }
              return
            }
            if (obj.type === 'error' || obj.type === 'turn.failed') {
              sendEvent({
                type: 'error',
                error: obj.message || obj.error?.message || 'Codex 执行失败',
                conversationId: latestConversationId,
              })
            }
          }
        } catch {
          // ignore non-JSON stdout lines
        }
      }

      child.stdout.on('data', (chunk) => {
        stdoutBuf += chunk.toString('utf8')
        let idx
        while ((idx = stdoutBuf.indexOf('\n')) !== -1) {
          const line = stdoutBuf.slice(0, idx)
          stdoutBuf = stdoutBuf.slice(idx + 1)
          processLine(line)
        }
      })

      child.stderr.on('data', (chunk) => {
        stderrBuf += chunk.toString('utf8')
      })

      child.on('error', (err) => {
        activeAgentProcesses.delete(requestId)
        sendEvent({ type: 'error', error: `启动 ${vendor} Agent 失败：${err.message}` })
        sendEvent({ type: 'done', exitCode: -1, conversationId: latestConversationId })
      })

      child.on('close', (code) => {
        if (stdoutBuf.trim()) {
          processLine(stdoutBuf)
        }
        activeAgentProcesses.delete(requestId)
        if (code !== 0 && stderrBuf.trim()) {
          sendEvent({ type: 'error', error: stderrBuf.trim().slice(0, 500) })
        }
        sendEvent({ type: 'done', exitCode: code ?? 0, conversationId: latestConversationId })
      })

      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('mind:ai:abort-agent', async (_event, requestId) => {
    const rid = String(requestId || '')
    if (warmAgyWorker && warmAgyWorker.activeTurn?.requestId === rid) {
      destroyWarmAgyWorker()
      return { ok: true }
    }
    const child = activeAgentProcesses.get(rid)
    if (child) {
      killProcessTree(child)
      activeAgentProcesses.delete(rid)
      return { ok: true }
    }
    return { ok: false }
  })

  ipcMain.handle('mind:ai:trigger-voice-input', async () => {
    if (process.platform !== 'win32') {
      return { ok: false, message: '当前系统请使用系统听写快捷键' }
    }
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.focus()
      }
      const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class MindVoiceKey {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  public static void TriggerWinH() {
    keybd_event(0x5B, 0, 0, UIntPtr.Zero);
    keybd_event(0x48, 0, 0, UIntPtr.Zero);
    System.Threading.Thread.Sleep(40);
    keybd_event(0x48, 0, 2, UIntPtr.Zero);
    keybd_event(0x5B, 0, 2, UIntPtr.Zero);
  }
}
"@
[MindVoiceKey]::TriggerWinH()
`
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript], { windowsHide: true, timeout: 6000 }, () => {})
      return { ok: true }
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) }
    }
  })

  // ---------------- Obsidian 知识库连接插件 IPC ----------------
  ipcMain.handle('mind:obsidian:detect', async (_event, customCliPath) => {
    const info = detectObsidianInstallation(customCliPath)
    return { ok: true, ...info }
  })

  ipcMain.handle('mind:obsidian:list-folders', async (_event, vaultPath) => {
    if (!vaultPath || typeof vaultPath !== 'string' || !fs.existsSync(vaultPath)) {
      return { ok: false, folders: [] }
    }
    try {
      const folders = fs
        .readdirSync(vaultPath, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
        .map((d) => d.name)
        .slice(0, 24)
      return { ok: true, folders }
    } catch {
      return { ok: false, folders: [] }
    }
  })

  ipcMain.handle('mind:obsidian:open', async (_event, payload) => {
    const vaultName = typeof payload?.vaultName === 'string' ? payload.vaultName.trim() : ''
    const file = typeof payload?.file === 'string' ? payload.file.trim() : ''
    try {
      if (vaultName) {
        const params = new URLSearchParams({ vault: vaultName })
        if (file) params.set('file', file)
        await shell.openExternal(`obsidian://open?${params.toString()}`)
        return { ok: true }
      }
      const info = detectObsidianInstallation()
      if (info.exePath) {
        const child = spawn(info.exePath, [], { detached: true, stdio: 'ignore' })
        child.unref()
        return { ok: true }
      }
      return { ok: false, error: '未找到 Obsidian 客户端' }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  // ---------------- Zotero 文献库连接插件 IPC ----------------
  function resolveBundledCli(filename) {
    const candidates = [
      path.join(process.resourcesPath || '', 'cli', filename),
      path.join(__dirname, 'cli', filename),
    ]
    for (const p of candidates) {
      if (p && fs.existsSync(p)) return p
    }
    return ''
  }

  function detectZoteroInstallation(customCliPath) {
    let dataDir = ''
    const appData = process.env.APPDATA || ''
    const profilesDir = path.join(appData, 'Zotero', 'Zotero', 'Profiles')
    if (fs.existsSync(profilesDir)) {
      try {
        const dirs = fs.readdirSync(profilesDir, { withFileTypes: true }).filter((d) => d.isDirectory())
        for (const d of dirs) {
          const prefsPath = path.join(profilesDir, d.name, 'prefs.js')
          if (!fs.existsSync(prefsPath)) continue
          const text = fs.readFileSync(prefsPath, 'utf8')
          const m = text.match(/user_pref\("extensions\.zotero\.dataDir",\s*"([^"]+)"\)/)
          if (m && m[1]) {
            const candidate = m[1].replace(/\\\\/g, '\\')
            if (fs.existsSync(path.join(candidate, 'zotero.sqlite'))) {
              dataDir = candidate
              break
            }
          }
        }
      } catch {
        // ignore
      }
    }
    if (!dataDir) {
      const homeDefault = path.join(os.homedir(), 'Zotero')
      if (fs.existsSync(path.join(homeDefault, 'zotero.sqlite'))) {
        dataDir = homeDefault
      }
    }

    const exeCandidates = [
      dataDir ? path.join(path.dirname(dataDir), 'zotero.exe') : '',
      'F:\\SCI_software\\zotero\\zotero.exe',
      'C:\\Program Files\\Zotero\\zotero.exe',
      'C:\\Program Files (x86)\\Zotero\\zotero.exe',
      'E:\\software\\Zotero\\zotero.exe',
    ].filter(Boolean)
    const exePath = exeCandidates.find((p) => fs.existsSync(p)) || ''

    const custom = typeof customCliPath === 'string' ? customCliPath.trim() : ''
    const cliPath = custom && fs.existsSync(custom) ? custom : resolveBundledCli('zotero-cli.cmd')

    return {
      dataDir,
      dbExists: Boolean(dataDir && fs.existsSync(path.join(dataDir, 'zotero.sqlite'))),
      exePath,
      cliPath,
      cliExists: Boolean(cliPath && fs.existsSync(cliPath)),
    }
  }

  async function checkZoteroLocalApi() {
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 1200)
      const res = await fetch('http://127.0.0.1:23119/connector/ping', { signal: ctrl.signal })
      clearTimeout(timer)
      return res.ok
    } catch {
      return false
    }
  }

  ipcMain.handle('mind:zotero:detect', async (_event, customCliPath) => {
    const info = detectZoteroInstallation(customCliPath)
    const localApiOnline = await checkZoteroLocalApi()
    return { ok: true, ...info, localApiOnline }
  })

  ipcMain.handle('mind:zotero:open', async (_event, payload) => {
    const itemKey = typeof payload?.itemKey === 'string' ? payload.itemKey.trim() : ''
    try {
      if (itemKey) {
        await shell.openExternal(`zotero://select/library/items/${encodeURIComponent(itemKey)}`)
        return { ok: true }
      }
      const info = detectZoteroInstallation()
      if (info.exePath) {
        const child = spawn(info.exePath, [], { detached: true, stdio: 'ignore' })
        child.unref()
        return { ok: true }
      }
      return { ok: false, error: '未找到 Zotero 客户端程序' }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  // ---------------- NeoRead 阅读库连接插件 IPC ----------------
  function detectNeoReadInstallation(customCliPath) {
    let libraryDir = ''
    const appData = process.env.APPDATA || ''
    const locFile = path.join(appData, 'NeoRead', 'library-location.json')
    if (fs.existsSync(locFile)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(locFile, 'utf8'))
        const dir = typeof parsed?.directory === 'string' ? parsed.directory.trim() : ''
        if (dir && fs.existsSync(path.join(dir, 'neoread.sqlite'))) {
          libraryDir = dir
        }
      } catch {
        // ignore
      }
    }
    if (!libraryDir) {
      const fallback = path.join(appData, 'NeoRead', 'library')
      if (fs.existsSync(path.join(fallback, 'neoread.sqlite'))) {
        libraryDir = fallback
      }
    }

    const exeCandidates = [
      'E:\\software\\Neoread\\NeoRead.exe',
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'NeoRead', 'NeoRead.exe'),
      'C:\\Program Files\\NeoRead\\NeoRead.exe',
    ].filter(Boolean)
    const exePath = exeCandidates.find((p) => fs.existsSync(p)) || ''

    const custom = typeof customCliPath === 'string' ? customCliPath.trim() : ''
    const cliPath = custom && fs.existsSync(custom) ? custom : resolveBundledCli('neoread-cli.cmd')

    return {
      libraryDir,
      dbExists: Boolean(libraryDir && fs.existsSync(path.join(libraryDir, 'neoread.sqlite'))),
      exePath,
      cliPath,
      cliExists: Boolean(cliPath && fs.existsSync(cliPath)),
    }
  }

  ipcMain.handle('mind:neoread:detect', async (_event, customCliPath) => {
    const info = detectNeoReadInstallation(customCliPath)
    return { ok: true, ...info }
  })

  ipcMain.handle('mind:neoread:open', async () => {
    try {
      const info = detectNeoReadInstallation()
      if (info.exePath) {
        const child = spawn(info.exePath, [], { detached: true, stdio: 'ignore' })
        child.unref()
        return { ok: true }
      }
      return { ok: false, error: '未找到 NeoRead 客户端程序' }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  // ---------------- 默认浏览器连接插件 IPC ----------------
  function detectBrowsersInstallation(customCliPath) {
    const local = process.env.LOCALAPPDATA || ''
    const defs = [
      {
        id: 'chrome',
        name: 'Google Chrome',
        exes: [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        ],
      },
      {
        id: 'edge',
        name: 'Microsoft Edge',
        exes: [
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ],
      },
      {
        id: 'brave',
        name: 'Brave',
        exes: [
          'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
          path.join(local, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
        ],
      },
      {
        id: 'firefox',
        name: 'Mozilla Firefox',
        exes: [
          'C:\\Program Files\\Mozilla Firefox\\firefox.exe',
          'C:\\Program Files (x86)\\Mozilla Firefox\\firefox.exe',
        ],
      },
    ]
    const installed = defs
      .map((b) => ({ id: b.id, name: b.name, exePath: b.exes.find((p) => fs.existsSync(p)) || '' }))
      .filter((b) => b.exePath)

    const custom = typeof customCliPath === 'string' ? customCliPath.trim() : ''
    const cliPath = custom && fs.existsSync(custom) ? custom : resolveBundledCli('browser-cli.cmd')
    return {
      installed,
      defaultBrowserId: installed.find((b) => b.id === 'chrome')?.id || installed[0]?.id || 'auto',
      cliPath,
      cliExists: Boolean(cliPath && fs.existsSync(cliPath)),
    }
  }

  async function checkBrowserCdp(port = 9222) {
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 1200)
      const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: ctrl.signal })
      clearTimeout(timer)
      if (!res.ok) return { online: false, tabCount: 0 }
      const list = await res.json()
      const tabs = Array.isArray(list) ? list.filter((t) => t.type === 'page') : []
      return { online: true, tabCount: tabs.length }
    } catch {
      return { online: false, tabCount: 0 }
    }
  }

  ipcMain.handle('mind:browser:detect', async (_event, payload) => {
    const customCliPath = typeof payload?.cliPath === 'string' ? payload.cliPath : ''
    const port = Number(payload?.cdpPort) || 9222
    const info = detectBrowsersInstallation(customCliPath)
    const cdp = await checkBrowserCdp(port)
    return { ok: true, ...info, cdpOnline: cdp.online, cdpTabCount: cdp.tabCount }
  })

  ipcMain.handle('mind:browser:launch-debug', async (_event, payload) => {
    const browserId = typeof payload?.browserId === 'string' ? payload.browserId : 'chrome'
    const port = Number(payload?.cdpPort) || 9222
    const info = detectBrowsersInstallation()
    const target =
      info.installed.find((b) => b.id === browserId && b.id !== 'firefox') ||
      info.installed.find((b) => b.id !== 'firefox')
    if (!target) {
      return { ok: false, error: '未检测到支持远程调试的 Chrome / Edge / Brave 浏览器' }
    }
    try {
      const debugProfile = path.join(os.tmpdir(), `mind-browser-cdp-${target.id}`)
      const child = spawn(
        target.exePath,
        [`--remote-debugging-port=${port}`, `--user-data-dir=${debugProfile}`, '--no-first-run'],
        { detached: true, stdio: 'ignore' },
      )
      child.unref()
      return { ok: true, browserName: target.name, port }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  // ---------------- 微信与 QQ 社交软件连接插件 IPC ----------------
  function detectSocialApps(payload) {
    const customWeChat = typeof payload?.wechatExe === 'string' ? payload.wechatExe.trim() : ''
    const customQQ = typeof payload?.qqExe === 'string' ? payload.qqExe.trim() : ''
    const customCli = typeof payload?.cliPath === 'string' ? payload.cliPath.trim() : ''

    const wechatCandidates = [
      customWeChat,
      'E:\\software\\微信\\Weixin\\Weixin.exe',
      'C:\\Program Files\\Tencent\\Weixin\\Weixin.exe',
      'C:\\Program Files\\Tencent\\WeChat\\WeChat.exe',
      'C:\\Program Files (x86)\\Tencent\\WeChat\\WeChat.exe',
      'D:\\Program Files\\Tencent\\WeChat\\WeChat.exe',
    ].filter(Boolean)
    const qqCandidates = [
      customQQ,
      'E:\\software\\QQ\\QQ.exe',
      'C:\\Program Files\\Tencent\\QQNT\\QQ.exe',
      'C:\\Program Files (x86)\\Tencent\\QQ\\Bin\\QQ.exe',
    ].filter(Boolean)

    const wechatExe = wechatCandidates.find((p) => fs.existsSync(p)) || ''
    const qqExe = qqCandidates.find((p) => fs.existsSync(p)) || ''
    const cliPath = customCli && fs.existsSync(customCli) ? customCli : resolveBundledCli('social-cli.cmd')

    return {
      wechatExe,
      qqExe,
      cliPath,
      cliExists: Boolean(cliPath && fs.existsSync(cliPath)),
    }
  }

  ipcMain.handle('mind:social:detect', async (_event, payload) => {
    const info = detectSocialApps(payload)
    return { ok: true, ...info }
  })

  ipcMain.handle('mind:social:open', async (_event, payload) => {
    const appName = payload?.app === 'qq' ? 'qq' : 'wechat'
    const info = detectSocialApps(payload)
    const exe = appName === 'qq' ? info.qqExe : info.wechatExe
    if (!exe) {
      return { ok: false, error: `未找到 ${appName === 'qq' ? 'QQ' : '微信'} 客户端程序` }
    }
    try {
      const child = spawn(exe, [], { detached: true, stdio: 'ignore' })
      child.unref()
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  // ---------------- Office 与全格式文档操控插件 IPC ----------------
  ipcMain.handle('mind:office:detect', async (_event, customCliPath) => {
    const custom = typeof customCliPath === 'string' ? customCliPath.trim() : ''
    const cliPath = custom && fs.existsSync(custom) ? custom : resolveBundledCli('office-cli.cmd')
    let engines = []
    let pythonVersion = ''
    if (cliPath && fs.existsSync(cliPath)) {
      try {
        const res = await new Promise((resolve) => {
          execFile(
            'cmd.exe',
            ['/c', cliPath, '--json', 'status'],
            { windowsHide: true, timeout: 6000 },
            (err, stdout) => {
              if (err) resolve(null)
              else resolve(stdout)
            },
          )
        })
        if (res) {
          const parsed = JSON.parse(String(res).trim())
          pythonVersion = parsed.python || ''
          engines = Object.entries(parsed.engines || {})
            .filter(([, ok]) => ok)
            .map(([k]) => k)
        }
      } catch {
        // ignore
      }
    }
    return {
      ok: true,
      cliPath,
      cliExists: Boolean(cliPath && fs.existsSync(cliPath)),
      pythonVersion,
      engines,
    }
  })

  // ---------------- Computer Use 桌面鼠标键盘操控插件 IPC ----------------
  let registeredComputerHotkey = ''

  function registerComputerHotkey(accelerator, autoVoice) {
    if (registeredComputerHotkey) {
      try {
        globalShortcut.unregister(registeredComputerHotkey)
      } catch {
        // ignore
      }
      registeredComputerHotkey = ''
    }
    const acc = typeof accelerator === 'string' ? accelerator.trim() : ''
    if (!acc) return { ok: true, registered: false, hotkey: '' }
    try {
      const ok = globalShortcut.register(acc, () => {
        showMainWindow()
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('mind:computer:quick-summon', {
            autoVoice: Boolean(autoVoice),
          })
        }
      })
      if (ok) {
        registeredComputerHotkey = acc
        return { ok: true, registered: true, hotkey: acc }
      }
      return { ok: false, registered: false, hotkey: '', error: `快捷键 ${acc} 已被其他软件占用` }
    } catch (err) {
      return {
        ok: false,
        registered: false,
        hotkey: '',
        error: err instanceof Error ? err.message : String(err),
      }
    }
  }

  ipcMain.handle('mind:computer:detect', async (_event, customCliPath) => {
    const custom = typeof customCliPath === 'string' ? customCliPath.trim() : ''
    const cliPath = custom && fs.existsSync(custom) ? custom : resolveBundledCli('computer-cli.cmd')
    let pythonVersion = ''
    let screenWidth = 0
    let screenHeight = 0
    let engines = []
    if (cliPath && fs.existsSync(cliPath)) {
      try {
        const res = await new Promise((resolve) => {
          execFile(
            'cmd.exe',
            ['/c', cliPath, '--json', 'status'],
            { windowsHide: true, timeout: 6000 },
            (err, stdout) => {
              if (err) resolve(null)
              else resolve(stdout)
            },
          )
        })
        if (res) {
          const parsed = JSON.parse(String(res).trim())
          pythonVersion = parsed.python || ''
          screenWidth = Number(parsed.screen?.width) || 0
          screenHeight = Number(parsed.screen?.height) || 0
          engines = Object.entries(parsed.engines || {})
            .filter(([, ok]) => ok)
            .map(([k]) => k)
        }
      } catch {
        // ignore
      }
    }
    return {
      ok: true,
      cliPath,
      cliExists: Boolean(cliPath && fs.existsSync(cliPath)),
      pythonVersion,
      screenWidth,
      screenHeight,
      engines,
    }
  })

  ipcMain.handle('mind:computer:set-hotkey', async (_event, payload) => {
    const accelerator = typeof payload?.hotkey === 'string' ? payload.hotkey : ''
    const autoVoice = Boolean(payload?.autoVoice)
    return registerComputerHotkey(accelerator, autoVoice)
  })

  // ---------------- 本机 Skill 扫描（同步 ~/.gemini/config/skills 与工作区自定义 Skill） ----------------
  function parseSkillMarkdown(filePath, fallbackId) {
    try {
      const raw = fs.readFileSync(filePath, 'utf8')
      let name = fallbackId
      let description = ''
      let body = raw.trim()
      const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
      if (fm) {
        const meta = fm[1]
        body = (fm[2] || '').trim()
        const nameMatch = meta.match(/^name:\s*["']?(.+?)["']?\s*$/m)
        const descMatch = meta.match(/^description:\s*["']?(.+?)["']?\s*$/m)
        if (nameMatch?.[1]) name = nameMatch[1].trim()
        if (descMatch?.[1]) description = descMatch[1].trim()
      }
      if (!description) {
        const firstLine = body
          .split(/\r?\n/)
          .map((l) => l.replace(/^#+\s*/, '').trim())
          .find((l) => l.length > 0)
        description = firstLine || '本机自定义 Skill 工作流'
      }
      return {
        id: fallbackId,
        name,
        description,
        instructions: body,
        filePath,
      }
    } catch {
      return null
    }
  }

  ipcMain.handle('mind:skills:scan-local', async () => {
    const userProfile = process.env.USERPROFILE || process.env.HOME || ''
    const dirs = [
      path.join(userProfile, '.gemini', 'config', 'skills'),
    ].filter((d) => d && fs.existsSync(d))

    const found = []
    const seen = new Set()
    for (const rootDir of dirs) {
      let entries = []
      try {
        entries = fs.readdirSync(rootDir, { withFileTypes: true })
      } catch {
        continue
      }
      for (const entry of entries) {
        if (!entry.isDirectory()) continue
        const skillMd = path.join(rootDir, entry.name, 'SKILL.md')
        if (!fs.existsSync(skillMd)) continue
        const parsed = parseSkillMarkdown(skillMd, entry.name)
        if (parsed && !seen.has(parsed.id)) {
          seen.add(parsed.id)
          found.push(parsed)
        }
      }
    }
    return {
      ok: true,
      skillsDir: path.join(userProfile, '.gemini', 'config', 'skills'),
      skills: found,
    }
  })

  ipcMain.handle('mind:skills:open-dir', async () => {
    const userProfile = process.env.USERPROFILE || process.env.HOME || ''
    const dir = path.join(userProfile, '.gemini', 'config', 'skills')
    try {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
      await shell.openPath(dir)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  // ---------------- 独立可读资源与画布文件存储（直连 Obsidian 仓库 F:\Obsidian\liushuo\资源） ----------------
  const OBSIDIAN_VAULT_ROOT = 'F:\\Obsidian\\liushuo'
  const CANVAS_ROOT_DIR = path.join(OBSIDIAN_VAULT_ROOT, '资源')
  const LEGACY_MIND_RESOURCE_DIR = 'E:\\software\\Mind\\资源'
  const LEGACY_CANVAS_DIR = 'E:\\software\\Mind\\画布'
  const CANVAS_INDEX_FILE = path.join(CANVAS_ROOT_DIR, '.mind-index.json')

  function ensureCanvasRoot() {
    if (!fs.existsSync(CANVAS_ROOT_DIR)) {
      if (fs.existsSync(LEGACY_MIND_RESOURCE_DIR)) {
        try {
          fs.cpSync(LEGACY_MIND_RESOURCE_DIR, CANVAS_ROOT_DIR, { recursive: true })
        } catch {
          // fallback to mkdir
        }
      } else if (fs.existsSync(LEGACY_CANVAS_DIR)) {
        try {
          fs.cpSync(LEGACY_CANVAS_DIR, CANVAS_ROOT_DIR, { recursive: true })
        } catch {
          // fallback to mkdir
        }
      }
    }
    if (!fs.existsSync(CANVAS_ROOT_DIR)) {
      fs.mkdirSync(CANVAS_ROOT_DIR, { recursive: true })
    }
  }

  function sanitizeWinName(raw, fallback) {
    const cleaned = String(raw || '')
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
      .replace(/[. ]+$/g, '')
      .trim()
    return cleaned || fallback
  }

  function readCanvasIndex() {
    ensureCanvasRoot()
    try {
      if (fs.existsSync(CANVAS_INDEX_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(CANVAS_INDEX_FILE, 'utf8'))
        return {
          folders: parsed && typeof parsed.folders === 'object' && parsed.folders ? parsed.folders : {},
          files: parsed && typeof parsed.files === 'object' && parsed.files ? parsed.files : {},
        }
      }
    } catch {
      // ignore corrupted index
    }
    return { folders: {}, files: {} }
  }

  function writeCanvasIndex(index) {
    ensureCanvasRoot()
    fs.writeFileSync(CANVAS_INDEX_FILE, JSON.stringify(index, null, 2), 'utf8')
  }

  function resolveUniqueCanvasRelPath(index, noteId, folderDirName, baseTitle) {
    const ownerOf = new Map()
    for (const [id, rel] of Object.entries(index.files)) {
      ownerOf.set(String(rel).toLowerCase(), id)
    }
    for (let i = 0; i < 200; i += 1) {
      const suffix = i === 0 ? '' : ` (${i + 1})`
      const rel = path.join(folderDirName, `${baseTitle}${suffix}.canvas`)
      const lower = rel.toLowerCase()
      const owner = ownerOf.get(lower)
      if (!owner || owner === noteId) {
        const abs = path.join(CANVAS_ROOT_DIR, rel)
        if (!fs.existsSync(abs) || owner === noteId) {
          return rel
        }
      }
    }
    return path.join(folderDirName, `${baseTitle}_${noteId.slice(-6)}.canvas`)
  }

  function saveCanvasFileInternal(index, payload) {
    ensureCanvasRoot()
    const id = String(payload?.id || '').trim()
    if (!id) return null
    const folderId = String(payload?.folderId || 'default').trim()
    const folderName = String(payload?.folderName || '未分类').trim() || '未分类'
    const title = String(payload?.title || '未命名画布').trim() || '未命名画布'
    const folderDirName = sanitizeWinName(folderName, '未分类')
    const baseTitle = sanitizeWinName(title, '未命名画布')

    const folderAbs = path.join(CANVAS_ROOT_DIR, folderDirName)
    if (!fs.existsSync(folderAbs)) fs.mkdirSync(folderAbs, { recursive: true })
    index.folders[folderId] = folderDirName

    const prevRel = index.files[id]
    const nextRel = resolveUniqueCanvasRelPath(index, id, folderDirName, baseTitle)
    const nextAbs = path.join(CANVAS_ROOT_DIR, nextRel)

    const doc = payload?.doc && typeof payload.doc === 'object' ? payload.doc : {}
    const fileContent = {
      format: 'mind-canvas',
      version: 1,
      id,
      title,
      folder: folderName,
      updatedAt: payload?.updatedAt || new Date().toISOString(),
      viewport: doc.viewport || { x: 0, y: 0, zoom: 1 },
      blocks: Array.isArray(doc.blocks) ? doc.blocks : [],
      connections: Array.isArray(doc.connections) ? doc.connections : [],
    }
    fs.writeFileSync(nextAbs, JSON.stringify(fileContent, null, 2), 'utf8')

    if (prevRel && prevRel.toLowerCase() !== nextRel.toLowerCase()) {
      const prevAbs = path.join(CANVAS_ROOT_DIR, prevRel)
      try {
        if (fs.existsSync(prevAbs)) fs.unlinkSync(prevAbs)
      } catch {
        // ignore old file cleanup error
      }
    }
    index.files[id] = nextRel
    return nextAbs
  }

  ipcMain.handle('mind:canvas:save-file', async (_event, payload) => {
    try {
      const index = readCanvasIndex()
      const filePath = saveCanvasFileInternal(index, payload)
      writeCanvasIndex(index)
      return { ok: true, filePath: filePath || '' }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('mind:canvas:delete-file', async (_event, payload) => {
    try {
      const id = String(payload?.id || '').trim()
      if (!id) return { ok: true }
      const index = readCanvasIndex()
      const rel = index.files[id]
      if (rel) {
        const abs = path.join(CANVAS_ROOT_DIR, rel)
        if (fs.existsSync(abs)) fs.unlinkSync(abs)
        delete index.files[id]
        writeCanvasIndex(index)
      }
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('mind:canvas:rename-folder', async (_event, payload) => {
    try {
      const folderId = String(payload?.folderId || '').trim()
      const nextDirName = sanitizeWinName(payload?.folderName, '未分类')
      if (!folderId) return { ok: true }
      const index = readCanvasIndex()
      const prevDirName = index.folders[folderId]
      const nextAbs = path.join(CANVAS_ROOT_DIR, nextDirName)
      if (prevDirName && prevDirName !== nextDirName) {
        const prevAbs = path.join(CANVAS_ROOT_DIR, prevDirName)
        if (fs.existsSync(prevAbs) && !fs.existsSync(nextAbs)) {
          fs.renameSync(prevAbs, nextAbs)
        } else if (!fs.existsSync(nextAbs)) {
          fs.mkdirSync(nextAbs, { recursive: true })
        }
        const prefix = `${prevDirName}${path.sep}`.toLowerCase()
        for (const [noteId, rel] of Object.entries(index.files)) {
          if (String(rel).toLowerCase().startsWith(prefix)) {
            index.files[noteId] = path.join(nextDirName, path.basename(rel))
          }
        }
      } else if (!fs.existsSync(nextAbs)) {
        fs.mkdirSync(nextAbs, { recursive: true })
      }
      index.folders[folderId] = nextDirName
      writeCanvasIndex(index)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('mind:canvas:delete-folder', async (_event, payload) => {
    try {
      const folderId = String(payload?.folderId || '').trim()
      const index = readCanvasIndex()
      const dirName = index.folders[folderId] || (payload?.folderName ? sanitizeWinName(payload.folderName, '') : '')
      if (dirName) {
        const abs = path.join(CANVAS_ROOT_DIR, dirName)
        if (fs.existsSync(abs)) {
          fs.rmSync(abs, { recursive: true, force: true })
        }
        const prefix = `${dirName}${path.sep}`.toLowerCase()
        for (const [noteId, rel] of Object.entries(index.files)) {
          if (String(rel).toLowerCase().startsWith(prefix)) {
            delete index.files[noteId]
          }
        }
      }
      if (folderId) delete index.folders[folderId]
      writeCanvasIndex(index)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('mind:canvas:sync-all', async (_event, payload) => {
    try {
      ensureCanvasRoot()
      const index = readCanvasIndex()
      const folders = Array.isArray(payload?.folders) ? payload.folders : []
      const canvases = Array.isArray(payload?.canvases) ? payload.canvases : []

      for (const f of folders) {
        const dirName = sanitizeWinName(f?.name, '未分类')
        const abs = path.join(CANVAS_ROOT_DIR, dirName)
        if (!fs.existsSync(abs)) fs.mkdirSync(abs, { recursive: true })
        if (f?.id) index.folders[f.id] = dirName
      }

      const activeIds = new Set()
      for (const item of canvases) {
        if (item?.id) {
          activeIds.add(item.id)
          saveCanvasFileInternal(index, item)
        }
      }

      // 清理已删除画布的索引（保留磁盘上用户手动放入的未知文件）
      for (const id of Object.keys(index.files)) {
        if (!activeIds.has(id)) {
          delete index.files[id]
        }
      }

      writeCanvasIndex(index)
      return { ok: true, rootDir: CANVAS_ROOT_DIR, count: canvases.length }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('mind:canvas:open-dir', async (_event, folderName) => {
    try {
      ensureCanvasRoot()
      const target = folderName
        ? path.join(CANVAS_ROOT_DIR, sanitizeWinName(folderName, '未分类'))
        : CANVAS_ROOT_DIR
      if (!fs.existsSync(target)) fs.mkdirSync(target, { recursive: true })
      await shell.openPath(target)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  function buildLocalFileInfo(fullPath) {
    const stat = fs.statSync(fullPath)
    const name = path.basename(fullPath)
    const ext = path.extname(name).toLowerCase()
    const imageExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'])
    let thumbnailDataUrl = ''
    if (imageExts.has(ext) && stat.size <= 4 * 1024 * 1024) {
      try {
        const mime =
          ext === '.jpg' || ext === '.jpeg'
            ? 'image/jpeg'
            : ext === '.webp'
              ? 'image/webp'
              : ext === '.gif'
                ? 'image/gif'
                : ext === '.bmp'
                  ? 'image/bmp'
                  : 'image/png'
        thumbnailDataUrl = `data:${mime};base64,${fs.readFileSync(fullPath).toString('base64')}`
      } catch {
        // ignore thumbnail error
      }
    }
    return {
      name,
      path: fullPath,
      ext,
      size: stat.size,
      updatedAt: stat.mtime.toISOString(),
      ...(thumbnailDataUrl ? { thumbnailDataUrl } : {}),
    }
  }

  ipcMain.handle('mind:canvas:list-files', async (_event, folderName) => {
    try {
      ensureCanvasRoot()
      const folderDirName = sanitizeWinName(folderName, '未分类')
      const dirAbs = path.join(CANVAS_ROOT_DIR, folderDirName)
      if (!fs.existsSync(dirAbs)) {
        return { ok: true, files: [] }
      }
      const entries = fs.readdirSync(dirAbs, { withFileTypes: true })
      const files = []
      for (const entry of entries) {
        if (!entry.isFile()) continue
        if (entry.name.startsWith('.')) continue
        if (entry.name.toLowerCase().endsWith('.canvas')) continue
        const fullPath = path.join(dirAbs, entry.name)
        try {
          files.push(buildLocalFileInfo(fullPath))
        } catch {
          // ignore unreadable entry
        }
      }
      files.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      return { ok: true, files }
    } catch (err) {
      return { ok: false, files: [], error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('mind:canvas:import-files', async (_event, payload) => {
    try {
      ensureCanvasRoot()
      const folderDirName = sanitizeWinName(payload?.folderName, '未分类')
      const dirAbs = path.join(CANVAS_ROOT_DIR, folderDirName)
      if (!fs.existsSync(dirAbs)) fs.mkdirSync(dirAbs, { recursive: true })

      let sourcePaths = Array.isArray(payload?.filePaths) ? payload.filePaths.filter((p) => typeof p === 'string' && p.trim()) : []
      if (sourcePaths.length === 0) {
        const result = await dialog.showOpenDialog(mainWindow || undefined, {
          title: '导入文件到资料文件夹（支持任意格式文件）',
          properties: ['openFile', 'multiSelections'],
          filters: [
            { name: '所有文件 (*.*)', extensions: ['*'] },
            {
              name: '科研 / 代码 / 办公常用文件',
              extensions: [
                'canvas',
                'json',
                'doc',
                'docx',
                'xls',
                'xlsx',
                'csv',
                'tsv',
                'ppt',
                'pptx',
                'pdf',
                'txt',
                'md',
                'py',
                'ipynb',
                'm',
                'mat',
                'r',
                'edf',
                'set',
                'fdt',
                'fif',
                'nii',
                'gz',
                'png',
                'jpg',
                'jpeg',
                'webp',
                'gif',
                'bmp',
                'zip',
                'rar',
                '7z',
              ],
            },
          ],
        })
        if (result.canceled || !result.filePaths.length) {
          return { ok: true, canceled: true, copiedFiles: [], canvasFiles: [] }
        }
        sourcePaths = result.filePaths
      }

      const copiedFiles = []
      const canvasFiles = []

      for (const srcPath of sourcePaths) {
        if (!fs.existsSync(srcPath)) continue
        try {
          if (fs.statSync(srcPath).isDirectory()) continue
        } catch {
          continue
        }
        const origName = path.basename(srcPath)
        const ext = path.extname(origName).toLowerCase()

        if (ext === '.canvas') {
          try {
            canvasFiles.push({ name: origName, content: fs.readFileSync(srcPath, 'utf8') })
          } catch {
            // ignore
          }
          continue
        }

        // 其他所有文件（Word / Excel / PPT / PDF / TXT / MD / 图片 / 任意文件）完整原样存入 E:\software\Mind\资源\<文件夹>\
        const base = path.basename(origName, ext)
        const safeBase = sanitizeWinName(base, '文件')
        let targetAbs = path.join(dirAbs, `${safeBase}${ext}`)
        let idx = 2
        while (fs.existsSync(targetAbs) && path.resolve(targetAbs).toLowerCase() !== path.resolve(srcPath).toLowerCase()) {
          targetAbs = path.join(dirAbs, `${safeBase} (${idx})${ext}`)
          idx += 1
        }
        if (path.resolve(targetAbs).toLowerCase() !== path.resolve(srcPath).toLowerCase()) {
          fs.copyFileSync(srcPath, targetAbs)
        }
        copiedFiles.push(buildLocalFileInfo(targetAbs))
      }

      return { ok: true, copiedFiles, canvasFiles }
    } catch (err) {
      return {
        ok: false,
        copiedFiles: [],
        canvasFiles: [],
        error: err instanceof Error ? err.message : String(err),
      }
    }
  })

  ipcMain.handle('mind:canvas:import-canvas-attachment', async (_event, payload) => {
    try {
      ensureCanvasRoot()
      const folderDirName = sanitizeWinName(payload?.folderName, '未分类')
      const attachDir = path.join(CANVAS_ROOT_DIR, folderDirName, '_files')
      if (!fs.existsSync(attachDir)) fs.mkdirSync(attachDir, { recursive: true })

      let sourcePaths = Array.isArray(payload?.filePaths)
        ? payload.filePaths.filter((p) => typeof p === 'string' && p.trim())
        : []
      if (sourcePaths.length === 0) {
        const result = await dialog.showOpenDialog(mainWindow || undefined, {
          title: '选择要放入画布的文件（支持任意格式，如 .py / .m / .mat / Word / Excel / PPT / PDF）',
          properties: ['openFile', 'multiSelections'],
          filters: [
            { name: '所有文件 (*.*)', extensions: ['*'] },
            {
              name: '科研 / 代码 / 办公文件',
              extensions: [
                'py',
                'ipynb',
                'm',
                'mat',
                'r',
                'edf',
                'set',
                'fdt',
                'fif',
                'nii',
                'gz',
                'doc',
                'docx',
                'xls',
                'xlsx',
                'csv',
                'tsv',
                'ppt',
                'pptx',
                'pdf',
                'txt',
                'md',
                'json',
                'xml',
                'zip',
                'rar',
                '7z',
              ],
            },
          ],
        })
        if (result.canceled || !result.filePaths.length) {
          return { ok: true, canceled: true, files: [] }
        }
        sourcePaths = result.filePaths
      }

      const files = []
      for (const srcPath of sourcePaths) {
        if (!fs.existsSync(srcPath)) continue
        try {
          if (fs.statSync(srcPath).isDirectory()) continue
        } catch {
          continue
        }
        const origName = path.basename(srcPath)
        const ext = path.extname(origName).toLowerCase()
        const base = path.basename(origName, ext)
        const safeBase = sanitizeWinName(base, '文件')
        let targetAbs = path.join(attachDir, `${safeBase}${ext}`)
        let idx = 2
        while (fs.existsSync(targetAbs) && path.resolve(targetAbs).toLowerCase() !== path.resolve(srcPath).toLowerCase()) {
          targetAbs = path.join(attachDir, `${safeBase} (${idx})${ext}`)
          idx += 1
        }
        if (path.resolve(targetAbs).toLowerCase() !== path.resolve(srcPath).toLowerCase()) {
          fs.copyFileSync(srcPath, targetAbs)
        }
        const stat = fs.statSync(targetAbs)
        files.push({
          name: origName,
          path: targetAbs,
          ext,
          size: stat.size,
          updatedAt: stat.mtime.toISOString(),
        })
      }
      return { ok: true, files }
    } catch (err) {
      return { ok: false, files: [], error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('mind:canvas:open-file', async (_event, filePath) => {
    try {
      if (!filePath || !fs.existsSync(filePath)) return { ok: false, error: '文件不存在' }
      const errMsg = await shell.openPath(filePath)
      if (errMsg) return { ok: false, error: errMsg }
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  // 浏览 Obsidian 超级知识库目录（F:\Obsidian\liushuo 及其任意子目录）
  ipcMain.handle('mind:obsidian:browse-dir', async (_event, relPath) => {
    try {
      const vaultRoot = path.resolve(OBSIDIAN_VAULT_ROOT)
      if (!fs.existsSync(vaultRoot)) {
        return { ok: false, root: vaultRoot, currentRel: '', folders: [], files: [], error: `未找到 Obsidian 目录：${vaultRoot}` }
      }
      const safeRel = typeof relPath === 'string' ? relPath.replace(/^[/\\]+/, '') : ''
      const targetAbs = path.resolve(vaultRoot, safeRel)
      if (!targetAbs.toLowerCase().startsWith(vaultRoot.toLowerCase()) || !fs.existsSync(targetAbs)) {
        return { ok: false, root: vaultRoot, currentRel: '', folders: [], files: [], error: '目录不存在' }
      }

      const entries = fs.readdirSync(targetAbs, { withFileTypes: true })
      const folders = []
      const files = []
      for (const entry of entries) {
        if (entry.name.startsWith('.')) continue
        const fullPath = path.join(targetAbs, entry.name)
        const childRel = safeRel ? `${safeRel}/${entry.name}` : entry.name
        if (entry.isDirectory()) {
          let itemCount = 0
          try {
            itemCount = fs.readdirSync(fullPath).filter((n) => !n.startsWith('.')).length
          } catch {
            // ignore
          }
          const stat = fs.statSync(fullPath)
          folders.push({
            name: entry.name,
            relPath: childRel,
            path: fullPath,
            itemCount,
            updatedAt: stat.mtime.toISOString(),
          })
        } else if (entry.isFile()) {
          try {
            files.push(buildLocalFileInfo(fullPath))
          } catch {
            // ignore
          }
        }
      }
      folders.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
      files.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      return { ok: true, root: vaultRoot, currentRel: safeRel, folders, files }
    } catch (err) {
      return {
        ok: false,
        root: OBSIDIAN_VAULT_ROOT,
        currentRel: '',
        folders: [],
        files: [],
        error: err instanceof Error ? err.message : String(err),
      }
    }
  })

  ipcMain.handle('mind:canvas:reveal-file', async (_event, filePath) => {
    try {
      if (!filePath || !fs.existsSync(filePath)) return { ok: false, error: '文件不存在' }
      shell.showItemInFolder(filePath)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('mind:canvas:delete-local-file', async (_event, filePath) => {
    try {
      if (!filePath) return { ok: true }
      const resolved = path.resolve(filePath)
      const rootResolved = path.resolve(CANVAS_ROOT_DIR)
      if (!resolved.toLowerCase().startsWith(rootResolved.toLowerCase())) {
        return { ok: false, error: '仅允许删除资源目录内的文件' }
      }
      if (fs.existsSync(resolved)) fs.unlinkSync(resolved)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  // ---------------- 科研资料库（本地 NotebookLM）文档按页解析 ----------------
  function extractDocumentViaPython(filePath) {
    return new Promise((resolve) => {
      const pyScript = [
        'import sys, json, os',
        'fp = sys.argv[1]',
        'ext = os.path.splitext(fp)[1].lower()',
        'pages = []',
        'try:',
        '    if ext == ".pdf":',
        '        try:',
        '            import fitz',
        '            doc = fitz.open(fp)',
        '            for i, page in enumerate(doc):',
        '                t = (page.get_text("text") or "").strip()',
        '                if t:',
        '                    pages.append({"page": i + 1, "text": t})',
        '            doc.close()',
        '        except Exception:',
        '            import pypdf',
        '            reader = pypdf.PdfReader(fp)',
        '            for i, page in enumerate(reader.pages):',
        '                t = (page.extract_text() or "").strip()',
        '                if t:',
        '                    pages.append({"page": i + 1, "text": t})',
        '    elif ext == ".docx":',
        '        import docx',
        '        d = docx.Document(fp)',
        '        paras = [p.text.strip() for p in d.paragraphs if p.text and p.text.strip()]',
        '        for tbl in d.tables:',
        '            for row in tbl.rows:',
        '                cells = [c.text.strip() for c in row.cells if c.text and c.text.strip()]',
        '                if cells:',
        '                    paras.append(" | ".join(cells))',
        '        buf, page_no = [], 1',
        '        cur_len = 0',
        '        for p in paras:',
        '            buf.append(p)',
        '            cur_len += len(p)',
        '            if cur_len >= 1800:',
        '                pages.append({"page": page_no, "text": "\\n".join(buf)})',
        '                buf, cur_len, page_no = [], 0, page_no + 1',
        '        if buf:',
        '            pages.append({"page": page_no, "text": "\\n".join(buf)})',
        '    print(json.dumps({"ok": True, "pages": pages}, ensure_ascii=False))',
        'except Exception as e:',
        '    print(json.dumps({"ok": False, "error": str(e), "pages": []}, ensure_ascii=False))',
      ].join('\n')

      execFile(
        'python',
        ['-X', 'utf8', '-c', pyScript, filePath],
        { windowsHide: true, timeout: 45000, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } },
        (err, stdout) => {
          if (err && !stdout) {
            resolve({ ok: false, pages: [], error: err.message })
            return
          }
          try {
            const parsed = JSON.parse(String(stdout || '').trim())
            resolve({
              ok: Boolean(parsed.ok),
              pages: Array.isArray(parsed.pages) ? parsed.pages : [],
              error: parsed.error || undefined,
            })
          } catch {
            resolve({ ok: false, pages: [], error: '文档解析输出格式异常' })
          }
        },
      )
    })
  }

  function splitTextIntoPages(rawText, pageSize = 2000) {
    const clean = String(rawText || '').trim()
    if (!clean) return []
    const lines = clean.split(/\r?\n/)
    const pages = []
    let buf = []
    let curLen = 0
    let pageNo = 1
    for (const line of lines) {
      buf.push(line)
      curLen += line.length + 1
      if (curLen >= pageSize) {
        pages.push({ page: pageNo, text: buf.join('\n').trim() })
        buf = []
        curLen = 0
        pageNo += 1
      }
    }
    if (buf.length > 0) {
      const joined = buf.join('\n').trim()
      if (joined) pages.push({ page: pageNo, text: joined })
    }
    return pages
  }

  function extractCanvasJsonToText(rawText) {
    try {
      const parsed = JSON.parse(rawText)
      const parts = []
      if (parsed.title) parts.push(`# ${parsed.title}`)
      if (Array.isArray(parsed.blocks)) {
        for (const blk of parsed.blocks) {
          if (blk.type === 'text' && blk.text) parts.push(String(blk.text))
          else if (blk.type === 'table' && Array.isArray(blk.rows)) {
            parts.push(blk.rows.map((r) => (Array.isArray(r) ? r.join(' | ') : '')).join('\n'))
          } else if (blk.type === 'mindmap' && blk.root) {
            const walk = (node, depth = 0) => {
              if (!node) return
              parts.push(`${'  '.repeat(depth)}- ${node.label || ''}`)
              if (Array.isArray(node.children)) node.children.forEach((c) => walk(c, depth + 1))
            }
            walk(blk.root, 0)
          }
        }
      } else if (Array.isArray(parsed.nodes)) {
        for (const n of parsed.nodes) {
          if (n && typeof n.text === 'string' && n.text.trim()) parts.push(n.text.trim())
        }
      }
      return parts.join('\n\n')
    } catch {
      return rawText
    }
  }

  async function parseNotebookFilePaths(filePaths) {
    const imageExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'])
    const files = []
    for (const filePath of filePaths) {
      if (!filePath || typeof filePath !== 'string' || !fs.existsSync(filePath)) continue
      try {
        if (fs.statSync(filePath).isDirectory()) continue
      } catch {
        continue
      }
      const name = path.basename(filePath)
      const ext = path.extname(filePath).toLowerCase()
      try {
        if (imageExts.has(ext)) {
          const mime =
            ext === '.jpg' || ext === '.jpeg'
              ? 'image/jpeg'
              : ext === '.webp'
                ? 'image/webp'
                : ext === '.gif'
                  ? 'image/gif'
                  : ext === '.bmp'
                    ? 'image/bmp'
                    : 'image/png'
          const base64 = fs.readFileSync(filePath).toString('base64')
          const imageDataUrl = `data:${mime};base64,${base64}`
          files.push({
            name,
            path: filePath,
            kind: 'image',
            imageDataUrl,
            pages: [{ page: 1, text: `[图片资料：${name}]\n本地路径：${filePath}` }],
            totalChars: name.length,
          })
        } else if (ext === '.pdf' || ext === '.docx') {
          const res = await extractDocumentViaPython(filePath)
          const pages = res.pages || []
          const totalChars = pages.reduce((sum, p) => sum + String(p.text || '').length, 0)
          files.push({
            name,
            path: filePath,
            kind: ext === '.pdf' ? 'pdf' : 'docx',
            pages,
            totalChars,
            error: res.ok ? undefined : res.error || '解析失败',
          })
        } else {
          const rawText = fs.readFileSync(filePath, 'utf8')
          const text = ext === '.canvas' ? extractCanvasJsonToText(rawText) : rawText
          const pages = splitTextIntoPages(text, 2000)
          const totalChars = pages.reduce((sum, p) => sum + p.text.length, 0)
          files.push({
            name,
            path: filePath,
            kind: ext === '.canvas' ? 'canvas' : ext === '.md' ? 'md' : 'txt',
            pages,
            totalChars,
          })
        }
      } catch (err) {
        files.push({
          name,
          path: filePath,
          kind: 'txt',
          pages: [],
          totalChars: 0,
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }
    return files
  }

  function decodeHtmlEntities(str) {
    return String(str || '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&#(\d+);/g, (_m, code) => {
        const n = Number(code)
        return Number.isFinite(n) ? String.fromCharCode(n) : ''
      })
  }

  function extractReadableHtml(html, fallbackTitle) {
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
    const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, ' ').trim() : fallbackTitle

    // 优先截取 <article> 或 <main>，没有则回退 <body>
    const articleMatch = html.match(/<article[^>]*>([\s\S]*?)<\/article>/i)
    const mainMatch = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i)
    const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
    let chunk = (articleMatch?.[1] || mainMatch?.[1] || bodyMatch?.[1] || html)
      .replace(/<script[\s\S]*?<\/script>/gi, '\n')
      .replace(/<style[\s\S]*?<\/style>/gi, '\n')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, '\n')
      .replace(/<svg[\s\S]*?<\/svg>/gi, '\n')
      .replace(/<nav[\s\S]*?<\/nav>/gi, '\n')
      .replace(/<footer[\s\S]*?<\/footer>/gi, '\n')
      .replace(/<header[\s\S]*?<\/header>/gi, '\n')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<\/(p|div|h[1-6]|li|tr|section|blockquote|br)>/gi, '\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')

    chunk = decodeHtmlEntities(chunk)
      .split(/\r?\n/)
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .filter((line) => line.length > 0)
      .join('\n')

    return { title: title || fallbackTitle, text: chunk }
  }

  ipcMain.handle('mind:notebook:pick-and-parse-files', async (_event, defaultPath) => {
    const options = {
      title: '导入资料到科研资料库（支持 PDF / Word / 图片 / Markdown / TXT / 画布）',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: '科研文献、图片与笔记',
          extensions: ['pdf', 'docx', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'md', 'txt', 'canvas', 'json', 'csv'],
        },
        { name: '所有文件', extensions: ['*'] },
      ],
    }
    if (defaultPath && typeof defaultPath === 'string' && fs.existsSync(defaultPath)) {
      options.defaultPath = defaultPath
    }
    const result = await dialog.showOpenDialog(mainWindow || undefined, options)
    if (result.canceled || !result.filePaths.length) {
      return { ok: true, canceled: true, files: [] }
    }
    const files = await parseNotebookFilePaths(result.filePaths)
    return { ok: true, files }
  })

  ipcMain.handle('mind:notebook:parse-file-paths', async (_event, filePaths) => {
    try {
      const list = Array.isArray(filePaths) ? filePaths : []
      const files = await parseNotebookFilePaths(list)
      return { ok: true, files }
    } catch (err) {
      return { ok: false, files: [], error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('mind:notebook:fetch-url', async (_event, rawUrl) => {
    try {
      const urlStr = String(rawUrl || '').trim()
      if (!/^https?:\/\//i.test(urlStr)) {
        return { ok: false, error: '请输入以 http:// 或 https:// 开头的有效网址' }
      }
      const res = await net.fetch(urlStr, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/pdf,text/plain;q=0.9,*/*;q=0.8',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        },
      })
      if (!res.ok) {
        return { ok: false, error: `网页抓取失败（HTTP ${res.status}）` }
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase()
      const parsedUrl = new URL(urlStr)
      const fallbackName = decodeURIComponent(path.basename(parsedUrl.pathname) || parsedUrl.hostname)

      // 若网址本身是图片链接，直接转成图片资料
      if (contentType.startsWith('image/')) {
        const mime = contentType.split(';')[0].trim() || 'image/png'
        const buf = Buffer.from(await res.arrayBuffer())
        const imageDataUrl = `data:${mime};base64,${buf.toString('base64')}`
        return {
          ok: true,
          file: {
            name: fallbackName || '网络图片',
            path: urlStr,
            kind: 'image',
            imageDataUrl,
            pages: [{ page: 1, text: `[网络图片资料：${fallbackName}]\n来源网址：${urlStr}` }],
            totalChars: fallbackName.length,
          },
        }
      }

      // 若网址本身是 PDF 文件（如 arXiv / bioRxiv / 论文直链），下载到临时文件按页解析
      if (contentType.includes('application/pdf') || parsedUrl.pathname.toLowerCase().endsWith('.pdf')) {
        const os = require('node:os')
        const tmpFile = path.join(os.tmpdir(), `mind_web_${Date.now()}.pdf`)
        try {
          const buf = Buffer.from(await res.arrayBuffer())
          fs.writeFileSync(tmpFile, buf)
          const extracted = await extractDocumentViaPython(tmpFile)
          const pages = extracted.pages || []
          const totalChars = pages.reduce((sum, p) => sum + String(p.text || '').length, 0)
          if (!extracted.ok || pages.length === 0) {
            return { ok: false, error: extracted.error || '未能从该 PDF 网址提取有效文本' }
          }
          return {
            ok: true,
            file: {
              name: fallbackName.endsWith('.pdf') ? fallbackName : `${fallbackName}.pdf`,
              path: urlStr,
              kind: 'pdf',
              pages,
              totalChars,
            },
          }
        } finally {
          try {
            if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile)
          } catch {
            // ignore
          }
        }
      }

      const rawText = await res.text()
      const isHtml = contentType.includes('text/html') || /<html[\s>]|<body[\s>]/i.test(rawText)
      const { title, text } = isHtml
        ? extractReadableHtml(rawText, parsedUrl.hostname)
        : { title: fallbackName, text: rawText.trim() }

      if (!text || text.length < 20) {
        return { ok: false, error: '该网页正文为空或需要登录后才能查看（建议复制正文用「粘贴文本」导入）' }
      }

      const fullContent = `来源网址：${urlStr}\n标题：${title}\n\n${text}`
      const pages = splitTextIntoPages(fullContent, 2000)
      const totalChars = pages.reduce((sum, p) => sum + p.text.length, 0)
      return {
        ok: true,
        file: {
          name: title.slice(0, 80),
          path: urlStr,
          kind: 'web',
          pages,
          totalChars,
        },
      }
    } catch (err) {
      return { ok: false, error: `抓取网页失败：${err instanceof Error ? err.message : String(err)}` }
    }
  })

  setupTray()
  createMainWindow(startInBackground)
})
