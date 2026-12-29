import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useCheckInReminder } from '../../hooks/useCheckInReminder'
import { useCloudSync } from '../../hooks/useCloudSync'
import { useReminderNotifications } from '../../hooks/useReminderNotifications'
import { useWorkspaceStore } from '../../store/workspace'
import { AIPage } from '../../pages/AIPage'
import { Dashboard } from '../../pages/Dashboard'
import { NotesPage } from '../../pages/NotesPage'
import { SettingsPage } from '../../pages/SettingsPage'
import { StudyPlanPage } from '../../pages/StudyPlanPage'
import { TasksPage } from '../../pages/TasksPage'
import { ToastHost } from '../ui/ToastHost'
import { MobileBottomNav, MobileTopBar } from './MobileNav'
import { Sidebar } from './Sidebar'

type TabKey = 'dashboard' | 'ai' | 'study-plan' | 'tasks' | 'notes' | 'settings'

function resolveTabKey(pathname: string): TabKey {
  if (pathname === '/ai') return 'ai'
  if (pathname === '/study-plan' || pathname === '/calendar' || pathname === '/planning') return 'study-plan'
  if (pathname === '/tasks') return 'tasks'
  if (pathname === '/notes' || pathname === '/resources') return 'notes'
  if (pathname === '/settings') return 'settings'
  return 'dashboard'
}

export function AppLayout() {
  useCheckInReminder()
  useReminderNotifications()
  useCloudSync()

  const hydrated = useWorkspaceStore((s) => s.hydrated)
  const pruneExpiredUnassignedTasks = useWorkspaceStore((s) => s.pruneExpiredUnassignedTasks)

  // 未归属项目的已完成任务在满 3 天后自动清理（启动、切回窗口及每 10 分钟检查一次）
  useEffect(() => {
    if (!hydrated) return
    pruneExpiredUnassignedTasks()
    const timer = window.setInterval(() => {
      pruneExpiredUnassignedTasks()
    }, 10 * 60 * 1000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') pruneExpiredUnassignedTasks()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [hydrated, pruneExpiredUnassignedTasks])

  const location = useLocation()
  const activeTab = resolveTabKey(location.pathname)
  const initialNotesFolder = location.pathname === '/resources' ? 'websites' : undefined

  // 按首次访问懒加载并永久保活（Keep-Alive）：切去别的页面再切回来时，100% 保留标签页、输入框草稿、打开的文件夹与画布视角
  const [mountedTabs, setMountedTabs] = useState<TabKey[]>(() => [activeTab])

  useEffect(() => {
    setMountedTabs((prev) => (prev.includes(activeTab) ? prev : [...prev, activeTab]))
  }, [activeTab])

  return (
    <div className="flex min-h-screen w-full flex-col lg:flex-row">
      <MobileTopBar />
      <Sidebar />
      <main className="min-w-0 flex-1 px-3 pb-24 pt-3 lg:px-4 lg:pb-10 lg:pr-6 lg:pt-5">
        <div className="mx-auto w-full max-w-[1400px]">
          {mountedTabs.includes('dashboard') ? (
            <div className={activeTab === 'dashboard' ? 'block' : 'hidden'}>
              <Dashboard />
            </div>
          ) : null}
          {mountedTabs.includes('ai') ? (
            <div className={activeTab === 'ai' ? 'block' : 'hidden'}>
              <AIPage />
            </div>
          ) : null}
          {mountedTabs.includes('study-plan') ? (
            <div className={activeTab === 'study-plan' ? 'block' : 'hidden'}>
              <StudyPlanPage />
            </div>
          ) : null}
          {mountedTabs.includes('tasks') ? (
            <div className={activeTab === 'tasks' ? 'block' : 'hidden'}>
              <TasksPage />
            </div>
          ) : null}
          {mountedTabs.includes('notes') ? (
            <div className={activeTab === 'notes' ? 'block' : 'hidden'}>
              <NotesPage initialFolder={initialNotesFolder} />
            </div>
          ) : null}
          {mountedTabs.includes('settings') ? (
            <div className={activeTab === 'settings' ? 'block' : 'hidden'}>
              <SettingsPage />
            </div>
          ) : null}
        </div>
      </main>
      <MobileBottomNav />
      <ToastHost />
    </div>
  )
}
