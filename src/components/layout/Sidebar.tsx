import {
  BookMarked,
  CalendarRange,
  Cloud,
  LayoutDashboard,
  ListChecks,
  NotebookPen,
  Moon,
  PictureInPicture2,
  RefreshCw,
  RotateCcw,
  Settings2,
  Sun,
  Undo2,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useClock } from '../../hooks/useClock'
import { isCloudSyncConfigured, pullFromCloud, useCloudSyncStore } from '../../lib/cloudSync'
import { formatClock, formatDateCN, todayISO } from '../../lib/date'
import { isDesktopHost, toggleDesktopWidget } from '../../lib/desktopBridge'
import { useWorkspaceStore } from '../../store/workspace'
import { toast } from '../../store/ui'
import { cn } from '../../lib/utils'

const NAV = [
  { to: '/', label: '总览首页', icon: LayoutDashboard },
  { to: '/study-plan', label: '学习计划', icon: CalendarRange },
  { to: '/tasks', label: '任务管理', icon: ListChecks },
  { to: '/notes', label: '笔记本', icon: NotebookPen },
  { to: '/resources', label: '网站资源', icon: BookMarked },
  { to: '/settings', label: '数据设置', icon: Settings2 },
]

export function Sidebar() {
  const now = useClock()
  const theme = useWorkspaceStore((s) => s.settings.theme)
  const toggleTheme = useWorkspaceStore((s) => s.toggleTheme)
  const undo = useWorkspaceStore((s) => s.undo)
  const lastActionLabel = useWorkspaceStore((s) => s.lastActionLabel)
  const undoCount = useWorkspaceStore((s) => s.undoStack.length)
  const syncConfig = useCloudSyncStore((s) => s.config)
  const syncStatus = useCloudSyncStore((s) => s.status)
  const cloudConfigured = isCloudSyncConfigured(syncConfig)
  const desktop = isDesktopHost()

  return (
    <aside className="sticky top-0 hidden h-screen w-[286px] shrink-0 px-3 py-4 lg:block">
      <div className="sidebar-shell flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div className="px-1 pb-1 pt-2 text-center">
        <h1 className="brand-mark bg-gradient-to-r from-violet-500 via-accent-500 to-gold-400 bg-clip-text text-center text-[28px] font-black leading-tight tracking-tight text-transparent">
          Mind
        </h1>
      </div>

      <div className="sidebar-clock px-4 py-3 text-center">
        <p className="text-[13.5px] font-bold text-navy-800 dark:text-ink-100">{formatDateCN(todayISO())}</p>
        <p className="mt-0.5 font-mono text-[13px] text-navy-400 dark:text-ink-400">{formatClock(now)}</p>
      </div>

      <nav className="flex flex-col gap-1">
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) => cn('nav-link', isActive && 'nav-link-active')}
          >
            <Icon size={17} strokeWidth={2} />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-2">
        {cloudConfigured ? (
          <button
            type="button"
            onClick={async () => {
              const res = await pullFromCloud(true)
              toast(res.message, res.ok ? 'success' : 'danger')
            }}
            className="btn btn-soft btn-sm w-full justify-center"
          >
            {syncStatus === 'syncing' ? <RefreshCw size={14} className="animate-spin" /> : <Cloud size={14} />}
            {syncStatus === 'syncing' ? '云端同步中…' : '云端拉取同步'}
          </button>
        ) : null}

        {desktop ? (
          <button
            type="button"
            onClick={() => {
              if (!toggleDesktopWidget()) {
                toast('请在 Mind.exe 桌面版中使用桌面小组件', 'info')
              }
            }}
            className="btn btn-soft btn-sm w-full justify-center"
          >
            <PictureInPicture2 size={14} />
            桌面小组件
          </button>
        ) : null}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={undo}
            disabled={undoCount === 0}
            title={lastActionLabel ? `撤销：${lastActionLabel}（Ctrl+Z）` : '暂无可撤销操作'}
            className="btn btn-soft btn-sm flex-1 disabled:opacity-40"
          >
            <Undo2 size={14} />
            撤销
          </button>
          <button type="button" onClick={toggleTheme} className="btn btn-soft btn-sm flex-1">
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            {theme === 'dark' ? '浅色' : '深色'}
          </button>
        </div>

        <p className="flex items-center gap-1.5 px-1 text-[11px] text-navy-300 dark:text-ink-500">
          <RotateCcw size={11} />
          最近操作：{lastActionLabel ?? '暂无'}
        </p>
      </div>
      </div>
    </aside>
  )
}

