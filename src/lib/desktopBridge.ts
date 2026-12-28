/**
 * 桌面端桥接工具：与 Electron (Chromium) 桌面外壳通信，实现 Windows 系统通知与原生毛玻璃主题同步。
 * 在普通浏览器 / 手机 PWA 中自动安全降级（使用浏览器 Notification API）。
 */

export interface AgyModelOption {
  id: string
  label: string
}

export interface AgyStreamEvent {
  requestId: string
  type: 'init' | 'delta' | 'status' | 'result' | 'error' | 'done'
  conversationId?: string
  model?: string
  text?: string
  response?: string
  status?: string
  error?: string
  exitCode?: number
  durationSeconds?: number
}

export type DesktopAgentVendor = 'antigravity' | 'claude' | 'codex' | 'custom'

export interface AgentStartPayload {
  requestId: string
  vendor: DesktopAgentVendor
  cliPath?: string
  prompt: string
  model?: string
  cwd?: string
  extraDirs?: string[]
  conversationId?: string
  permissionMode?: 'auto' | 'accept-edits' | 'plan' | 'bypass'
  customArgs?: string
}

export interface AgyUsageItem {
  group: string
  metric: string
  percentStr: string
  percent: number | null
  resetAt: string
}

export interface PickedAttachment {
  path?: string
  name: string
  isImage: boolean
  previewDataUrl?: string
  textContent?: string
}

export interface MindDesktopAIBridge {
  detectAgent: (vendor: DesktopAgentVendor, customPath?: string) => Promise<{ ok: boolean; path: string; message: string }>
  listAgyModels: (customPath?: string) => Promise<{ ok: boolean; models: AgyModelOption[]; error?: string }>
  getAgyUsage: (customPath?: string) => Promise<{ ok: boolean; items: AgyUsageItem[]; error?: string }>
  pickDirectory: (defaultPath?: string) => Promise<string | null>
  pickFiles: (defaultPath?: string) => Promise<PickedAttachment[]>
  triggerVoiceInput: () => Promise<{ ok: boolean; message?: string }>
  warmupAgent: (payload: {
    vendor: DesktopAgentVendor
    cliPath?: string
    model?: string
    cwd?: string
    extraDirs?: string[]
    conversationId?: string
    permissionMode?: 'auto' | 'accept-edits' | 'plan' | 'bypass'
  }) => Promise<{ ok: boolean }>
  startAgent: (payload: AgentStartPayload) => Promise<{ ok: boolean; error?: string }>
  abortAgent: (requestId: string) => Promise<{ ok: boolean }>
  onAgentEvent: (handler: (event: AgyStreamEvent) => void) => () => void
}

export interface ObsidianVaultInfo {
  id: string
  name: string
  path: string
  open: boolean
  exists: boolean
}

export interface ObsidianDetectResult {
  ok: boolean
  vaults: ObsidianVaultInfo[]
  cliPath: string
  cliExists: boolean
  exePath: string
  topFolders: string[]
}

export interface ObsidianBrowseFolderItem {
  name: string
  relPath: string
  path: string
  itemCount: number
  updatedAt: string
}

export interface ObsidianBrowseDirResult {
  ok: boolean
  root: string
  currentRel: string
  folders: ObsidianBrowseFolderItem[]
  files: LocalResourceFileItem[]
  error?: string
}

export interface MindDesktopObsidianBridge {
  detect: (customCliPath?: string) => Promise<ObsidianDetectResult>
  listFolders: (vaultPath: string) => Promise<{ ok: boolean; folders: string[] }>
  browseDir: (relPath?: string) => Promise<ObsidianBrowseDirResult>
  open: (payload?: { vaultName?: string; file?: string }) => Promise<{ ok: boolean; error?: string }>
}

export interface ZoteroDetectResult {
  ok: boolean
  dataDir: string
  dbExists: boolean
  exePath: string
  mcpCommand: string
  mcpArgs: string[]
  mcpInstalled: boolean
  mcpRegistered: boolean
  mcpConfigPath: string
  localApiOnline: boolean
}

export interface MindDesktopZoteroBridge {
  detect: (customMcpCommand?: string) => Promise<ZoteroDetectResult>
  syncMcp: (payload: { enabled: boolean; mcpCommand?: string }) => Promise<{
    ok: boolean
    changed: boolean
    registered: boolean
    configPath: string
    command: string
    installed: boolean
  }>
  open: (payload?: { itemKey?: string }) => Promise<{ ok: boolean; error?: string }>
}

export interface NeoReadDetectResult {
  ok: boolean
  libraryDir: string
  dbExists: boolean
  exePath: string
  cliPath: string
  cliExists: boolean
}

export interface MindDesktopNeoReadBridge {
  detect: (customCliPath?: string) => Promise<NeoReadDetectResult>
  open: () => Promise<{ ok: boolean; error?: string }>
}

export interface BrowserInfoItem {
  id: string
  name: string
  exePath: string
}

export interface BrowserDetectResult {
  ok: boolean
  installed: BrowserInfoItem[]
  defaultBrowserId: string
  mcpCommand: string
  mcpInstalled: boolean
  mcpRegistered: boolean
  mcpConfigPath: string
  cdpOnline: boolean
  cdpTabCount: number
}

export interface MindDesktopBrowserBridge {
  detect: (payload?: { mcpCommand?: string; cdpPort?: number }) => Promise<BrowserDetectResult>
  syncMcp: (payload: {
    enabled: boolean
    mcpCommand?: string
    connectionMode?: 'auto' | 'cdp'
    cdpPort?: number
  }) => Promise<{
    ok: boolean
    changed: boolean
    registered: boolean
    configPath: string
    command: string
    installed: boolean
  }>
  launchDebug: (payload?: { browserId?: string; cdpPort?: number }) => Promise<{
    ok: boolean
    browserName?: string
    port?: number
    error?: string
  }>
}

export interface SocialDetectResult {
  ok: boolean
  wechatExe: string
  qqExe: string
  cliPath: string
  cliExists: boolean
}

export interface MindDesktopSocialBridge {
  detect: (payload?: { wechatExe?: string; qqExe?: string; cliPath?: string }) => Promise<SocialDetectResult>
  open: (payload: { app: 'wechat' | 'qq'; wechatExe?: string; qqExe?: string }) => Promise<{ ok: boolean; error?: string }>
}

export interface OfficeDetectResult {
  ok: boolean
  cliPath: string
  cliExists: boolean
  pythonVersion: string
  engines: string[]
}

export interface MindDesktopOfficeBridge {
  detect: (customCliPath?: string) => Promise<OfficeDetectResult>
}

export interface ComputerUseDetectResult {
  ok: boolean
  cliPath: string
  cliExists: boolean
  pythonVersion: string
  screenWidth: number
  screenHeight: number
  engines: string[]
}

export interface MindDesktopComputerBridge {
  detect: (customCliPath?: string) => Promise<ComputerUseDetectResult>
  setHotkey: (payload: { hotkey: string; autoVoice: boolean }) => Promise<{
    ok: boolean
    registered: boolean
    hotkey: string
    error?: string
  }>
  onQuickSummon: (handler: (payload: { autoVoice: boolean }) => void) => () => void
}

export interface LocalSkillFileItem {
  id: string
  name: string
  description: string
  instructions: string
  filePath: string
}

export interface MindDesktopSkillsBridge {
  scanLocal: () => Promise<{ ok: boolean; skillsDir: string; skills: LocalSkillFileItem[] }>
  openDir: () => Promise<{ ok: boolean; error?: string }>
}

export interface CanvasFilePayload {
  id: string
  folderId: string
  folderName: string
  title: string
  updatedAt: string
  doc: unknown
}

export interface LocalResourceFileItem {
  name: string
  path: string
  ext: string
  size: number
  updatedAt: string
  thumbnailDataUrl?: string
}

export interface ImportedCanvasRawFile {
  name: string
  content: string
}

export interface MindDesktopCanvasBridge {
  saveFile: (payload: CanvasFilePayload) => Promise<{ ok: boolean; filePath?: string; error?: string }>
  deleteFile: (payload: { id: string }) => Promise<{ ok: boolean; error?: string }>
  renameFolder: (payload: { folderId: string; folderName: string }) => Promise<{ ok: boolean; error?: string }>
  deleteFolder: (payload: { folderId: string; folderName?: string }) => Promise<{ ok: boolean; error?: string }>
  syncAll: (payload: {
    folders: { id: string; name: string }[]
    canvases: CanvasFilePayload[]
  }) => Promise<{ ok: boolean; rootDir?: string; count?: number; error?: string }>
  openDir: (folderName?: string) => Promise<{ ok: boolean; error?: string }>
  listFiles: (folderName: string) => Promise<{ ok: boolean; files: LocalResourceFileItem[]; error?: string }>
  importFiles: (payload: { folderName: string; filePaths?: string[] }) => Promise<{
    ok: boolean
    canceled?: boolean
    copiedFiles: LocalResourceFileItem[]
    canvasFiles: ImportedCanvasRawFile[]
    error?: string
  }>
  importCanvasAttachment: (payload: { folderName: string; filePaths?: string[] }) => Promise<{
    ok: boolean
    canceled?: boolean
    files: LocalResourceFileItem[]
    error?: string
  }>
  openFile: (filePath: string) => Promise<{ ok: boolean; error?: string }>
  revealFile: (filePath: string) => Promise<{ ok: boolean; error?: string }>
  deleteLocalFile: (filePath: string) => Promise<{ ok: boolean; error?: string }>
}

export interface ParsedNotebookPage {
  page: number
  text: string
}

export interface ParsedNotebookFile {
  name: string
  path: string
  kind: 'pdf' | 'docx' | 'md' | 'txt' | 'canvas' | 'web' | 'image'
  pages: ParsedNotebookPage[]
  totalChars: number
  imageDataUrl?: string
  error?: string
}

export interface MindDesktopNotebookBridge {
  pickAndParseFiles: (defaultPath?: string) => Promise<{
    ok: boolean
    canceled?: boolean
    files: ParsedNotebookFile[]
    error?: string
  }>
  parseFilePaths: (filePaths: string[]) => Promise<{
    ok: boolean
    files: ParsedNotebookFile[]
    error?: string
  }>
  fetchUrl: (url: string) => Promise<{
    ok: boolean
    file?: ParsedNotebookFile
    error?: string
  }>
  getPathForFile: (file: File) => string
}

interface MindDesktopBridge {
  engine: 'chromium'
  notify: (title: string, body: string) => void
  syncTheme: (theme: 'light' | 'dark') => void
  openMain: () => void
  ai?: MindDesktopAIBridge
  obsidian?: MindDesktopObsidianBridge
  zotero?: MindDesktopZoteroBridge
  neoread?: MindDesktopNeoReadBridge
  browser?: MindDesktopBrowserBridge
  social?: MindDesktopSocialBridge
  office?: MindDesktopOfficeBridge
  computer?: MindDesktopComputerBridge
  skills?: MindDesktopSkillsBridge
  canvas?: MindDesktopCanvasBridge
  notebook?: MindDesktopNotebookBridge
}

declare global {
  interface Window {
    mindDesktop?: MindDesktopBridge
  }
}

export function isDesktopHost(): boolean {
  return typeof window !== 'undefined' && Boolean(window.mindDesktop)
}

/** 发送系统级桌面通知（在桌面端推送到 Windows 通知中心） */
export function sendSystemNotification(title: string, body: string): void {
  if (typeof window !== 'undefined' && window.mindDesktop) {
    window.mindDesktop.notify(title, body)
    return
  }

  // 浏览器环境兜底
  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'granted') {
      new Notification(title, { body })
    } else if (Notification.permission === 'default') {
      Notification.requestPermission().then((permission) => {
        if (permission === 'granted') new Notification(title, { body })
      })
    }
  }
}

/** 打开 Mind 主窗口 */
export function openMainWindow(): boolean {
  if (typeof window !== 'undefined' && window.mindDesktop) {
    window.mindDesktop.openMain()
    return true
  }
  return false
}

/** 同步浅色/深色主题给 Electron 桌面外壳，控制 Windows 11 原生毛玻璃（Acrylic）与深色标题栏 */
export function syncDesktopTheme(theme: 'light' | 'dark'): boolean {
  if (typeof window !== 'undefined' && window.mindDesktop) {
    window.mindDesktop.syncTheme(theme)
    return true
  }
  return false
}
