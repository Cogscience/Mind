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
const activeAgyProcesses = new Map()
const activeGeminiCliProcesses = new Map()

function resolveAgyExecutable(customPath) {
  const trimmed = typeof customPath === 'string' ? customPath.trim() : ''
  if (trimmed) {
    if (fs.existsSync(trimmed)) return trimmed
    return trimmed
  }
  const candidates = [
    path.join(process.env.LOCALAPPDATA || '', 'agy', 'bin', 'agy.exe'),
    path.join(process.env.USERPROFILE || '', 'AppData', 'Local', 'agy', 'bin', 'agy.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'agy', 'agy.exe'),
  ]
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate
  }
  return 'agy'
}

function resolveGeminiCliExecutable(customPath) {
  const trimmed = typeof customPath === 'string' ? customPath.trim() : ''
  if (trimmed) {
    if (fs.existsSync(trimmed)) return trimmed
    return trimmed
  }
  const candidates = [
    path.join(process.env.APPDATA || '', 'npm', 'gemini.cmd'),
    path.join(process.env.USERPROFILE || '', 'AppData', 'Roaming', 'npm', 'gemini.cmd'),
  ]
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate
  }
  return process.platform === 'win32' ? 'gemini.cmd' : 'gemini'
}

function getWindowsProxyEnv() {
  if (process.platform !== 'win32') return {}
  try {
    const { execFileSync } = require('node:child_process')
    const out = execFileSync(
      'reg',
      ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
      { windowsHide: true, encoding: 'utf8', timeout: 3000 },
    )
    const enabled = /ProxyEnable\s+REG_DWORD\s+0x1/i.test(out)
    const match = out.match(/ProxyServer\s+REG_SZ\s+([^\r\n]+)/i)
    if (enabled && match && match[1]) {
      const server = match[1].trim()
      const proxyUrl = /^https?:\/\//i.test(server) ? server : `http://${server}`
      return {
        HTTP_PROXY: proxyUrl,
        HTTPS_PROXY: proxyUrl,
        http_proxy: proxyUrl,
        https_proxy: proxyUrl,
        NODE_USE_ENV_PROXY: '1',
      }
    }
  } catch {
    // ignore
  }
  return {}
}

function checkGeminiCliAuth() {
  const home = process.env.USERPROFILE || process.env.HOME || ''
  if (!home) return { loggedIn: false, account: '' }
  const geminiDir = path.join(home, '.gemini')
  const oauthPath = path.join(geminiDir, 'oauth_creds.json')
  const accountsPath = path.join(geminiDir, 'google_accounts.json')
  let loggedIn = fs.existsSync(oauthPath)
  let account = ''
  if (fs.existsSync(accountsPath)) {
    try {
      const data = JSON.parse(fs.readFileSync(accountsPath, 'utf8'))
      if (data && typeof data.active === 'string' && data.active.trim()) {
        account = data.active.trim()
        loggedIn = true
      }
    } catch {
      // ignore
    }
  }
  return { loggedIn, account }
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

app.on('before-quit', () => {
  allowExit = true
  for (const child of activeAgyProcesses.values()) {
    killProcessTree(child)
  }
  activeAgyProcesses.clear()
  for (const child of activeGeminiCliProcesses.values()) {
    killProcessTree(child)
  }
  activeGeminiCliProcesses.clear()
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

  ipcMain.handle('mind:ai:detect-agy', async (_event, customPath) => {
    const exe = resolveAgyExecutable(customPath)
    return await new Promise((resolve) => {
      execFile(exe, ['--help'], { windowsHide: true, timeout: 10000 }, (err) => {
        if (err) {
          resolve({
            ok: false,
            path: exe,
            message: `未检测到可用的 Antigravity CLI（${exe}）：${err.message}`,
          })
          return
        }
        resolve({
          ok: true,
          path: exe,
          message: `已检测到 Antigravity CLI：${exe}`,
        })
      })
    })
  })

  ipcMain.handle('mind:ai:list-agy-models', async (_event, customPath) => {
    const exe = resolveAgyExecutable(customPath)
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

  ipcMain.handle('mind:ai:pick-directory', async (_event, defaultPath) => {
    const options = {
      title: '选择 Antigravity 工作目录',
      properties: ['openDirectory'],
    }
    if (defaultPath && typeof defaultPath === 'string' && fs.existsSync(defaultPath)) {
      options.defaultPath = defaultPath
    }
    const result = await dialog.showOpenDialog(mainWindow || undefined, options)
    if (result.canceled || !result.filePaths.length) return null
    return result.filePaths[0]
  })

  ipcMain.handle('mind:ai:start-agy', async (event, payload) => {
    const requestId = String(payload?.requestId || '')
    const prompt = String(payload?.prompt || '')
    if (!requestId || !prompt.trim()) {
      return { ok: false, error: '请求参数不完整' }
    }

    const exe = resolveAgyExecutable(payload?.agyPath)
    const args = ['--output-format', 'stream-json']
    if (payload?.model && typeof payload.model === 'string' && payload.model.trim()) {
      args.push('--model', payload.model.trim())
    }
    if (payload?.conversationId && typeof payload.conversationId === 'string' && payload.conversationId.trim()) {
      args.push('--conversation', payload.conversationId.trim())
    }
    const perm = payload?.permissionMode || 'auto'
    if (perm === 'bypass') {
      args.push('--dangerously-skip-permissions')
    } else if (perm === 'auto' || perm === 'accept-edits' || perm === 'plan') {
      args.push('--mode', perm)
    }
    args.push('-p', prompt)

    const requestedCwd = typeof payload?.cwd === 'string' ? payload.cwd.trim() : ''
    const cwd = requestedCwd && fs.existsSync(requestedCwd) ? requestedCwd : process.cwd()

    const sendEvent = (data) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('mind:ai:agy-event', { requestId, ...data })
      }
    }

    try {
      const child = spawn(exe, args, {
        cwd,
        env: { ...process.env },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      activeAgyProcesses.set(requestId, child)

      let stdoutBuf = ''
      let stderrBuf = ''
      let latestConversationId = payload?.conversationId || ''

      const processLine = (line) => {
        const trimmed = line.trim()
        if (!trimmed) return
        try {
          const obj = JSON.parse(trimmed)
          const convId =
            obj.conversation_id ||
            obj.step_update?.conversation_id ||
            obj.result?.conversation_id ||
            latestConversationId
          if (convId) latestConversationId = convId

          if (obj.event === 'init') {
            sendEvent({ type: 'init', conversationId: latestConversationId, model: obj.init?.model })
            return
          }
          if (obj.event === 'step_update' && obj.step_update) {
            const su = obj.step_update
            if (su.step_type === 'agent_response' && typeof su.text_delta === 'string' && su.text_delta.length > 0) {
              sendEvent({ type: 'delta', text: su.text_delta, conversationId: latestConversationId })
              return
            }
            if (su.step_type === 'thought' || su.thought_delta) {
              sendEvent({ type: 'status', text: '正在思考…', conversationId: latestConversationId })
              return
            }
            if (su.step_type && su.step_type !== 'user_input' && su.step_type !== 'agent_response') {
              const label = su.tool_name || su.step_type
              sendEvent({ type: 'status', text: `执行步骤：${label}`, conversationId: latestConversationId })
            }
            return
          }
          if (obj.event === 'result' && obj.result) {
            sendEvent({
              type: 'result',
              conversationId: latestConversationId,
              response: typeof obj.result.response === 'string' ? obj.result.response : '',
              status: obj.result.status || 'SUCCESS',
              error: obj.result.error || undefined,
              durationSeconds: obj.result.duration_seconds,
            })
            return
          }
        } catch {
          // Non-JSON stdout line, ignore or log softly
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
        activeAgyProcesses.delete(requestId)
        sendEvent({ type: 'error', error: `启动 Antigravity 失败：${err.message}` })
        sendEvent({ type: 'done', exitCode: -1, conversationId: latestConversationId })
      })

      child.on('close', (code) => {
        if (stdoutBuf.trim()) {
          processLine(stdoutBuf)
        }
        activeAgyProcesses.delete(requestId)
        if (code !== 0 && stderrBuf.trim()) {
          sendEvent({ type: 'error', error: stderrBuf.trim() })
        }
        sendEvent({ type: 'done', exitCode: code ?? 0, conversationId: latestConversationId })
      })

      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('mind:ai:abort-agy', async (_event, requestId) => {
    const child = activeAgyProcesses.get(String(requestId || ''))
    if (child) {
      killProcessTree(child)
      activeAgyProcesses.delete(String(requestId || ''))
      return { ok: true }
    }
    return { ok: false }
  })

  // ---------------- Google 官方 Gemini CLI (Google 账号 OAuth 登录，免 API Key) ----------------
  ipcMain.handle('mind:ai:detect-gemini-cli', async (_event, customPath) => {
    const exe = resolveGeminiCliExecutable(customPath)
    const auth = checkGeminiCliAuth()
    const runOpts = {
      windowsHide: true,
      timeout: 12000,
      shell: process.platform === 'win32',
    }
    return await new Promise((resolve) => {
      execFile(exe, ['--version'], runOpts, (err, stdout) => {
        if (err) {
          resolve({
            ok: false,
            path: exe,
            version: '',
            loggedIn: auth.loggedIn,
            account: auth.account,
            message: `未检测到 Gemini CLI（${exe}）：${err.message}`,
          })
          return
        }
        const version = String(stdout || '').trim()
        const authText = auth.loggedIn
          ? auth.account
            ? `（已登录：${auth.account}）`
            : '（已登录 Google 账号）'
          : '（尚未登录 Google 账号，请点击右侧「Google 账号登录」）'
        resolve({
          ok: true,
          path: exe,
          version,
          loggedIn: auth.loggedIn,
          account: auth.account,
          message: `已检测到 Gemini CLI v${version}${authText}`,
        })
      })
    })
  })

  ipcMain.handle('mind:ai:list-gemini-cli-models', async (_event, customPath) => {
    const exe = resolveGeminiCliExecutable(customPath)
    return await new Promise((resolve) => {
      execFile(
        exe,
        ['--list-models'],
        {
          windowsHide: true,
          timeout: 20000,
          shell: process.platform === 'win32',
          env: { ...process.env, ...getWindowsProxyEnv() },
        },
        (err, stdout, stderr) => {
          if (err) {
            resolve({
              ok: false,
              models: [],
              error: stderr?.trim() || err.message || '获取 Gemini CLI 模型列表失败',
            })
            return
          }
          const models = []
          for (const rawLine of String(stdout || '').split(/\r?\n/)) {
            const line = rawLine.trim()
            const m = line.match(/^([a-z0-9._-]+)\s+\(([^)]+)\)$/i)
            if (m) {
              models.push({ id: m[1].trim(), label: m[2].trim() === m[1].trim() ? m[1].trim() : `${m[2].trim()} (${m[1].trim()})` })
            }
          }
          resolve({ ok: true, models })
        },
      )
    })
  })

  ipcMain.handle('mind:ai:login-gemini-cli', async (_event, customPath) => {
    const exe = resolveGeminiCliExecutable(customPath)
    const proxyEnv = getWindowsProxyEnv()
    try {
      if (process.platform === 'win32') {
        const proxySetters = proxyEnv.HTTP_PROXY
          ? `$env:HTTP_PROXY='${proxyEnv.HTTP_PROXY}'; $env:HTTPS_PROXY='${proxyEnv.HTTPS_PROXY}'; $env:NODE_USE_ENV_PROXY='1'; `
          : ''
        const psCmd = `${proxySetters}Write-Host '请在下方选择 Login with Google 完成账号登录，登录成功后可输入 /quit 或直接关闭此窗口。' -ForegroundColor Cyan; & '${exe.replace(/'/g, "''")}'`
        const child = spawn('cmd.exe', ['/c', 'start', 'Mind - Gemini CLI Google 账号登录', 'powershell.exe', '-NoExit', '-Command', psCmd], {
          detached: true,
          stdio: 'ignore',
          windowsHide: false,
        })
        child.unref()
        return { ok: true, message: '已打开 Gemini CLI 登录终端，请在弹出的窗口中选择 Login with Google 完成授权。' }
      }
      return { ok: false, message: '请在终端中运行 gemini 完成登录' }
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('mind:ai:start-gemini-cli', async (event, payload) => {
    const requestId = String(payload?.requestId || '')
    const prompt = String(payload?.prompt || '')
    if (!requestId || !prompt.trim()) {
      return { ok: false, error: '请求参数不完整' }
    }

    const exe = resolveGeminiCliExecutable(payload?.geminiCliPath)
    const args = ['--output-format', 'stream-json', '--skip-trust']
    if (payload?.model && typeof payload.model === 'string' && payload.model.trim() && payload.model.trim() !== 'auto') {
      args.push('--model', payload.model.trim())
    }
    if (payload?.sessionId && typeof payload.sessionId === 'string' && payload.sessionId.trim()) {
      args.push('--resume', payload.sessionId.trim())
    }
    const mode = payload?.approvalMode || 'default'
    if (mode === 'default' || mode === 'auto_edit' || mode === 'yolo' || mode === 'plan') {
      args.push('--approval-mode', mode)
    }
    // 传入空 -p 并从 stdin 写入正文，避免 Windows cmd.exe 换行与长度转义问题
    args.push('-p', '""')

    const requestedCwd = typeof payload?.cwd === 'string' ? payload.cwd.trim() : ''
    const cwd = requestedCwd && fs.existsSync(requestedCwd) ? requestedCwd : process.cwd()

    const sendEvent = (data) => {
      if (!event.sender.isDestroyed()) {
        event.sender.send('mind:ai:gemini-cli-event', { requestId, ...data })
      }
    }

    try {
      const child = spawn(exe, args, {
        cwd,
        env: { ...process.env, ...getWindowsProxyEnv() },
        windowsHide: true,
        shell: process.platform === 'win32',
        stdio: ['pipe', 'pipe', 'pipe'],
      })
      activeGeminiCliProcesses.set(requestId, child)

      child.stdin.write(prompt, 'utf8')
      child.stdin.end()

      let stdoutBuf = ''
      let stderrBuf = ''
      let latestSessionId = payload?.sessionId || ''

      const processLine = (line) => {
        const trimmed = line.trim()
        if (!trimmed || !trimmed.startsWith('{')) return
        try {
          const obj = JSON.parse(trimmed)
          if (obj.session_id) latestSessionId = obj.session_id

          if (obj.type === 'init') {
            sendEvent({ type: 'init', conversationId: latestSessionId, model: obj.model })
            return
          }
          if (obj.type === 'message' && obj.role === 'assistant' && typeof obj.content === 'string' && obj.content.length > 0) {
            sendEvent({ type: 'delta', text: obj.content, conversationId: latestSessionId })
            return
          }
          if (obj.type === 'tool_use') {
            const toolName = obj.tool_name || obj.name || '工具'
            sendEvent({ type: 'status', text: `正在调用工具：${toolName}`, conversationId: latestSessionId })
            return
          }
          if (obj.type === 'tool_result') {
            sendEvent({ type: 'status', text: '正在整理结果…', conversationId: latestSessionId })
            return
          }
          if (obj.type === 'error') {
            sendEvent({ type: 'error', error: obj.message || obj.error || 'Gemini CLI 返回错误' })
            return
          }
          if (obj.type === 'result') {
            if (obj.status === 'error' || obj.error) {
              const errMsg = typeof obj.error === 'string' ? obj.error : obj.error?.message || 'Gemini CLI 执行失败'
              sendEvent({ type: 'error', error: errMsg })
            } else {
              sendEvent({ type: 'result', conversationId: latestSessionId, status: obj.status || 'success' })
            }
          }
        } catch {
          // ignore non-JSON log lines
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
        activeGeminiCliProcesses.delete(requestId)
        sendEvent({ type: 'error', error: `启动 Gemini CLI 失败：${err.message}` })
        sendEvent({ type: 'done', exitCode: -1, conversationId: latestSessionId })
      })

      child.on('close', (code) => {
        if (stdoutBuf.trim()) {
          processLine(stdoutBuf)
        }
        activeGeminiCliProcesses.delete(requestId)
        if (code !== 0 && stderrBuf.trim()) {
          const cleanErr = stderrBuf.trim()
          const needsLogin = /login|auth|credential|api.?key|oauth/i.test(cleanErr)
          sendEvent({
            type: 'error',
            error: needsLogin
              ? `尚未完成 Google 账号登录，请先前往「数据设置 → 内置 AI 助手 → Gemini CLI」点击「Google 账号登录」。\n\n原始信息：${cleanErr.slice(0, 260)}`
              : cleanErr.slice(0, 400),
          })
        }
        sendEvent({ type: 'done', exitCode: code ?? 0, conversationId: latestSessionId })
      })

      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('mind:ai:abort-gemini-cli', async (_event, requestId) => {
    const child = activeGeminiCliProcesses.get(String(requestId || ''))
    if (child) {
      killProcessTree(child)
      activeGeminiCliProcesses.delete(String(requestId || ''))
      return { ok: true }
    }
    return { ok: false }
  })

  setupTray()
  createMainWindow(startInBackground)
})
