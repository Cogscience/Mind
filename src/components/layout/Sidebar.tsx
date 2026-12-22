import {
  BookMarked,
  CalendarRange,
  LayoutDashboard,
  ListChecks,
  Moon,
  NotebookPen,
  RotateCcw,
  Settings2,
  Sparkles,
  Sun,
  Undo2,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useClock } from '../../hooks/useClock'
import { useAIStore } from '../../lib/ai'
import { formatClock, formatDateCN, todayISO } from '../../lib/date'
import { cn } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'

const NAV = [
  { to: '/', label: '首页', icon: LayoutDashboard },
  { to: '/ai', label: 'AI', icon: Sparkles },
  { to: '/study-plan', label: '计划', icon: CalendarRange },
  { to: '/tasks', label: '项目', icon: ListChecks },
  { to: '/notes', label: '画布', icon: NotebookPen },
  { to: '/resources', label: '资源', icon: BookMarked },
  { to: '/settings', label: '设置', icon: Settings2 },
]

export function Sidebar() {
  const now = useClock()
  const theme = useWorkspaceStore((s) => s.settings.theme)
  const toggleTheme = useWorkspaceStore((s) => s.toggleTheme)
  const undo = useWorkspaceStore((s) => s.undo)
  const lastActionLabel = useWorkspaceStore((s) => s.lastActionLabel)
  const undoCount = useWorkspaceStore((s) => s.undoStack.length)
  const aiRunning = useAIStore((s) => Object.values(s.runningSessionIds).some(Boolean))

  return (
    <aside className="sticky top-0 hidden h-screen w-[216px] shrink-0 px-2.5 py-4 lg:block">
      <div className="sidebar-shell flex h-full flex-col gap-3.5 overflow-y-auto p-3.5">
        <div className="px-1 pb-0.5 pt-1.5 text-center">
          <h1 className="text-center text-[26px] font-black leading-tight tracking-tight">
            <span className="brand-mark">Mind</span>
          </h1>
        </div>

        <div className="sidebar-clock px-3 py-2.5 text-center">
          <p className="text-[12.5px] font-bold text-navy-800 dark:text-ink-100">{formatDateCN(todayISO())}</p>
          <p className="mt-0.5 font-mono text-[12px] text-navy-400 dark:text-ink-400">{formatClock(now)}</p>
        </div>

        <nav className="flex flex-col gap-1">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) => cn('nav-link relative justify-center px-9', isActive && 'nav-link-active')}
            >
              <Icon size={16} strokeWidth={2} className="absolute left-4 shrink-0" />
              <span className="text-center">{label}</span>
              {to === '/ai' && aiRunning ? (
                <span
                  title="AI 正在后台执行任务…"
                  className="absolute right-3.5 h-2 w-2 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]"
                />
              ) : null}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto flex flex-col gap-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={undo}
              disabled={undoCount === 0}
              title={lastActionLabel ? `撤销：${lastActionLabel}（Ctrl+Z）` : '暂无可撤销操作'}
              className="btn btn-soft btn-sm flex-1 justify-center px-2 disabled:opacity-40"
            >
              <Undo2 size={13} />
              撤销
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="btn btn-soft btn-sm flex-1 justify-center px-2"
            >
              {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
              {theme === 'dark' ? '浅色' : '深色'}
            </button>
          </div>

          <p className="flex items-center justify-center gap-1 px-1 text-center text-[11px] text-navy-300 dark:text-ink-500">
            <RotateCcw size={11} className="shrink-0" />
            <span className="truncate">最近操作：{lastActionLabel ?? '暂无'}</span>
          </p>
        </div>
      </div>
    </aside>
  )
}
