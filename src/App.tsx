import { useCallback, useEffect } from 'react'
import { Route, Routes } from 'react-router-dom'
import { AppLayout } from './components/layout/AppLayout'
import { STORAGE_KEY } from './data/adapter'
import { isDesktopHost, syncDesktopTheme } from './lib/desktopBridge'
import { AIPage } from './pages/AIPage'
import { Dashboard } from './pages/Dashboard'
import { NotesPage } from './pages/NotesPage'
import { ResourcesPage } from './pages/ResourcesPage'
import { SettingsPage } from './pages/SettingsPage'
import { StudyPlanPage } from './pages/StudyPlanPage'
import { TasksPage } from './pages/TasksPage'
import { useWorkspaceStore } from './store/workspace'

export default function App() {
  const theme = useWorkspaceStore((s) => s.settings.theme)
  const accent = useWorkspaceStore((s) => s.settings.accent)
  const undo = useWorkspaceStore((s) => s.undo)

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
      <Route element={<AppLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="ai" element={<AIPage />} />
        <Route path="study-plan" element={<StudyPlanPage />} />
        {/* 兼容旧地址：即使旧收藏仍能打开对应视图 */}
        <Route path="calendar" element={<StudyPlanPage initialView="week" />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="notes" element={<NotesPage />} />
        <Route path="planning" element={<StudyPlanPage initialView="year" />} />
        <Route path="resources" element={<ResourcesPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<Dashboard />} />
      </Route>
    </Routes>
  )
}
