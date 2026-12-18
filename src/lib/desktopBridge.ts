/**
 * 桌面端桥接工具：与 Mind.exe (WebView2) 通信，实现 Windows 系统通知与桌面小组件控制。
 * 在普通浏览器中会自动安全降级（使用浏览器 Notification API 或忽略小组件控制）。
 */

interface WebViewHost {
  postMessage: (message: string) => void
}

declare global {
  interface Window {
    chrome?: {
      webview?: WebViewHost
    }
  }
}

export function isDesktopHost(): boolean {
  return typeof window !== 'undefined' && typeof window.chrome?.webview?.postMessage === 'function'
}

function postDesktopMessage(payload: Record<string, unknown>): boolean {
  if (!isDesktopHost()) return false
  try {
    window.chrome!.webview!.postMessage(JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

/** 发送系统级桌面通知（在 Mind.exe 中直接推送到 Windows 通知中心） */
export function sendSystemNotification(title: string, body: string): void {
  if (postDesktopMessage({ type: 'notify', title, body })) {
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

/** 打开 / 隐藏桌面小组件 */
export function toggleDesktopWidget(): boolean {
  return postDesktopMessage({ type: 'widget-toggle' })
}

/** 关闭（隐藏）桌面小组件 */
export function closeDesktopWidget(): boolean {
  return postDesktopMessage({ type: 'widget-close' })
}

/** 设置桌面小组件置顶状态 */
export function setDesktopWidgetPinned(pinned: boolean): boolean {
  return postDesktopMessage({ type: 'widget-pin', pinned })
}

/** 触发桌面小组件原生拖拽 */
export function startDesktopWidgetDrag(): boolean {
  return postDesktopMessage({ type: 'widget-drag' })
}

/** 触发桌面小组件右下角拖拽缩放 */
export function startDesktopWidgetResize(): boolean {
  return postDesktopMessage({ type: 'widget-resize' })
}

/** 从桌面小组件打开 Mind 主窗口 */
export function openMainWindow(): boolean {
  return postDesktopMessage({ type: 'open-main' })
}

/** 同步浅色/深色主题给 Windows 桌面外壳，用于开启/关闭原生毛玻璃（Acrylic）与深色标题栏 */
export function syncDesktopTheme(theme: 'light' | 'dark'): boolean {
  return postDesktopMessage({ type: 'theme-change', theme })
}
