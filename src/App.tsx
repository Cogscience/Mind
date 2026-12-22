import { useCallback, useEffect } from 'react'
import { Route, Routes, useNavigate } from 'react-router-dom'
import { AppLayout } from './components/layout/AppLayout'
import { STORAGE_KEY } from './data/adapter'
import { isDesktopHost, syncDesktopTheme } from './lib/desktopBridge'
import { usePluginsStore } from './lib/plugins'
import { useWorkspaceStore } from './store/workspace'

export default function App() {
  const navigate = useNavigate()
  const theme = useWorkspaceStore((s) => s.settings.theme)
  const accent = useWorkspaceStore((s) => s.settings.accent)
  const undo = useWorkspaceStore((s) => s.undo)
  const computerEnabled = usePluginsStore((s) => s.enabled['computer-use'])
  const computerHotkey = usePluginsStore((s) => s.computer.quickHotkey)
  const computerAutoVoice = usePluginsStore((s) => s.computer.autoVoiceOnSummon)

  // 同步 Computer Use 全局语音唤起快捷键，并监听系统快捷键唤起 Mind AI
  useEffect(() => {
    if (!isDesktopHost() || !window.mindDesktop?.computer) return
    void window.mindDesktop.computer.setHotkey({
      hotkey: computerEnabled ? computerHotkey : '',
      autoVoice: computerAutoVoice,
    })
  }, [computerEnabled, computerHotkey, computerAutoVoice])

  useEffect(() => {
    if (!isDesktopHost() || !window.mindDesktop?.computer?.onQuickSummon) return
    return window.mindDesktop.computer.onQuickSummon(({ autoVoice }) => {
      navigate('/ai')
      window.setTimeout(() => {
        window.dispatchEvent(new CustomEvent('mind:quick-voice-summon', { detail: { autoVoice } }))
      }, 160)
    })
  }, [navigate])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    document.documentElement.classList.toggle('desktop-glass', isDesktopHost())
    document.documentElement.dataset.accent = accent
    syncDesktopTheme(theme)

    const reapply = () => syncDesktopTheme(theme)
    window.addEventListener('focus', reapply)
    document.addEventListener('visibilitychange', reapply)
    return () => {
      window.removeEventListener('focus', reapply)
      document.removeEventListener('visibilitychange', reapply)
    }
  }, [theme, accent])

  // 全局撤销快捷键
  const handleKey = useCallback(
    (event: KeyboardEvent) => {
      const isUndo = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z'
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes((event.target as HTMLElement)?.tagName ?? '')
      if (isUndo && !typing) {
        event.preventDefault()
        undo()
      }
    },
    [undo],
  )

  useEffect(() => {
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [handleKey])

  // 主窗口与桌面小组件共享 localStorage，监听 storage 事件实现实时双向同步
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        void useWorkspaceStore.persist.rehydrate()
      }
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  return (
    <Routes>
      <Route path="*" element={<AppLayout />} />
    </Routes>
  )
}
