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

export interface AgyStartPayload {
  requestId: string
  agyPath?: string
  prompt: string
  model?: string
  cwd?: string
  conversationId?: string
  permissionMode?: 'auto' | 'accept-edits' | 'plan' | 'bypass'
}

export interface GeminiCliStartPayload {
  requestId: string
  geminiCliPath?: string
  prompt: string
  model?: string
  cwd?: string
  sessionId?: string
  approvalMode?: 'default' | 'auto_edit' | 'yolo' | 'plan'
}

export interface MindDesktopAIBridge {
  detectAgy: (customPath?: string) => Promise<{ ok: boolean; path: string; message: string }>
  listAgyModels: (customPath?: string) => Promise<{ ok: boolean; models: AgyModelOption[]; error?: string }>
  pickDirectory: (defaultPath?: string) => Promise<string | null>
  startAgy: (payload: AgyStartPayload) => Promise<{ ok: boolean; error?: string }>
  abortAgy: (requestId: string) => Promise<{ ok: boolean }>
  onAgyEvent: (handler: (event: AgyStreamEvent) => void) => () => void
  detectGeminiCli: (
    customPath?: string,
  ) => Promise<{ ok: boolean; path: string; version: string; loggedIn: boolean; account: string; message: string }>
  listGeminiCliModels: (customPath?: string) => Promise<{ ok: boolean; models: AgyModelOption[]; error?: string }>
  loginGeminiCli: (customPath?: string) => Promise<{ ok: boolean; message: string }>
  startGeminiCli: (payload: GeminiCliStartPayload) => Promise<{ ok: boolean; error?: string }>
  abortGeminiCli: (requestId: string) => Promise<{ ok: boolean }>
  onGeminiCliEvent: (handler: (event: AgyStreamEvent) => void) => () => void
}

interface MindDesktopBridge {
  engine: 'chromium'
  notify: (title: string, body: string) => void
  syncTheme: (theme: 'light' | 'dark') => void
  openMain: () => void
  ai?: MindDesktopAIBridge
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
