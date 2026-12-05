import {
  BookMarked,
  CalendarRange,
  Cloud,
  LayoutDashboard,
  ListChecks,
  Moon,
  NotebookPen,
  RefreshCw,
  Settings2,
  Sun,
  Undo2,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { isCloudSyncConfigured, pullFromCloud, useCloudSyncStore } from '../../lib/cloudSync'
import { formatDateCN, todayISO } from '../../lib/date'
import { cn } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'
import { toast } from '../../store/ui'

const MOBILE_NAV = [
  { to: '/', label: '首页', icon: LayoutDashboard },
  { to: '/study-plan', label: '计划', icon: CalendarRange },
  { to: '/tasks', label: '任务', icon: ListChecks },
  { to: '/notes', label: '笔记', icon: NotebookPen },
  { to: '/resources', label: '资源', icon: BookMarked },
  { to: '/settings', label: '设置', icon: Settings2 },
]

export function MobileTopBar() {
  const theme = useWorkspaceStore((s) => s.settings.theme)
  const toggleTheme = useWorkspaceStore((s) => s.toggleTheme)
  const undo = useWorkspaceStore((s) => s.undo)
  const undoCount = useWorkspaceStore((s) => s.undoStack.length)
  const syncConfig = useCloudSyncStore((s) => s.config)
  const syncStatus = useCloudSyncStore((s) => s.status)
  const configured = isCloudSyncConfigured(syncConfig)

  const handleQuickSync = async () => {
    const res = await pullFromCloud(true)
    toast(res.message, res.ok ? 'success' : 'danger')
  }

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between border-b border-navy-100/80 bg-white/90 px-3.5 py-2.5 backdrop-blur-md dark:border-ink-800 dark:bg-ink-950/90 lg:hidden">
      <div className="flex items-baseline gap-2">
        <span className="brand-mark bg-gradient-to-r from-violet-500 via-accent-500 to-gold-400 bg-clip-text text-[20px] font-black leading-none tracking-tight text-transparent">
          Mind
        </span>
        <span className="text-[11.5px] font-medium text-navy-400 dark:text-ink-400">{formatDateCN(todayISO())}</span>
      </div>

      <div className="flex items-center gap-1.5">
        {configured ? (
          <button
            type="button"
            onClick={handleQuickSync}
            title="从云端同步最新数据"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-navy-100 bg-white px-2 text-[11.5px] font-medium text-navy-600 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-200"
          >
            {syncStatus === 'syncing' ? <RefreshCw size={13} className="animate-spin" /> : <Cloud size={13} />}
            <span>同步</span>
          </button>
        ) : null}
        <button
          type="button"
          onClick={undo}
          disabled={undoCount === 0}
          title="撤销"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-navy-100 bg-white text-navy-600 disabled:opacity-40 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-200"
        >
          <Undo2 size={14} />
        </button>
        <button
          type="button"
          onClick={toggleTheme}
          title={theme === 'dark' ? '切换浅色' : '切换深色'}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-navy-100 bg-white text-navy-600 dark:border-ink-800 dark:bg-ink-900 dark:text-ink-200"
        >
          {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
        </button>
      </div>
    </header>
  )
}

export function MobileBottomNav() {
  return (
    <nav
      aria-label="底部导航"
      className="fixed bottom-0 left-0 right-0 z-30 border-t border-navy-100 bg-white/95 px-1.5 pt-1.5 backdrop-blur-md dark:border-ink-800 dark:bg-ink-950/95 lg:hidden"
      style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
    >
      <div className="grid grid-cols-6 gap-0.5">
        {MOBILE_NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              cn(
                'flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10.5px] font-semibold transition-colors',
                isActive
                  ? 'bg-navy-900 text-white dark:bg-accent-500 dark:text-white'
                  : 'text-navy-400 hover:text-navy-700 dark:text-ink-400 dark:hover:text-ink-100',
              )
            }
          >
            <Icon size={16} strokeWidth={2} />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
