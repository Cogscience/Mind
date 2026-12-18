import {
  CheckCircle2,
  Circle,
  ExternalLink,
  Pin,
  PinOff,
  Play,
  Plus,
  Square,
  TimerReset,
  X,
} from 'lucide-react'
import { useMemo, useState, type CSSProperties, type MouseEvent } from 'react'
import { SLOT_LABEL, SLOT_ORDER, formatDateCN, formatDuration, formatSeconds, todayISO } from '../lib/date'
import { DAILY_LIT_COLOR, isDailyLiteratureTask, tasksForDateWithDailyLit } from '../lib/dailyLiterature'
import {
  closeDesktopWidget,
  openMainWindow,
  setDesktopWidgetPinned,
  startDesktopWidgetDrag,
  startDesktopWidgetResize,
} from '../lib/desktopBridge'
import {
  buildFocusSummaries,
  formatFocusDuration,
  isTaskFocusing,
  runningFocusSecondsForTask,
} from '../lib/focus'
import { cn, resolveProjectColor, withAlpha } from '../lib/utils'
import { useClock } from '../hooks/useClock'
import { useWorkspaceStore } from '../store/workspace'

export function WidgetPage() {
  const now = useClock()
  const tasks = useWorkspaceStore((s) => s.tasks)
  const projects = useWorkspaceStore((s) => s.projects)
  const taskFocusSessions = useWorkspaceStore((s) => s.taskFocusSessions)
  const taskFocusTimer = useWorkspaceStore((s) => s.taskFocusTimer)
  const toggleTaskDone = useWorkspaceStore((s) => s.toggleTaskDone)
  const toggleTaskFocus = useWorkspaceStore((s) => s.toggleTaskFocus)
  const createTask = useWorkspaceStore((s) => s.createTask)

  const [pinned, setPinned] = useState(false)
  const [quickTitle, setQuickTitle] = useState('')

  const today = todayISO()
  const todayTasks = useMemo(
    () =>
      tasksForDateWithDailyLit(tasks, today).sort((a, b) => {
        const slotDiff = SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot)
        if (slotDiff !== 0) return slotDiff
        return a.order - b.order
      }),
    [tasks, today],
  )

  const doneCount = todayTasks.filter((t) => t.status === 'done').length

  const focusTotal = useMemo(() => {
    const summaries = buildFocusSummaries(tasks, taskFocusSessions, taskFocusTimer, projects, today, now.getTime())
    return summaries.reduce((sum, item) => sum + item.seconds, 0)
  }, [tasks, taskFocusSessions, taskFocusTimer, projects, today, now])

  const handleHeaderMouseDown = (event: MouseEvent<HTMLElement>) => {
    if (event.button !== 0) return
    const target = event.target as HTMLElement
    if (target.closest('button')) return
    startDesktopWidgetDrag()
  }

  const handleTogglePin = () => {
    const next = !pinned
    setPinned(next)
    setDesktopWidgetPinned(next)
  }

  const handleQuickAdd = () => {
    const title = quickTitle.trim()
    if (!title) return
    createTask({ title, scheduledDate: today, slot: 'allday' })
    setQuickTitle('')
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-white text-navy-900 select-none dark:bg-ink-950 dark:text-ink-100">
      {/* 可拖拽顶部栏 */}
      <header
        onMouseDown={handleHeaderMouseDown}
        className="flex cursor-move items-center justify-between border-b border-navy-100 bg-navy-50/70 px-3.5 py-2.5 dark:border-ink-800 dark:bg-ink-900/90"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-[14px] font-black tracking-tight text-navy-900 dark:text-ink-50">Mind</span>
            <span className="shrink-0 whitespace-nowrap rounded-full bg-accent-100 px-2 py-0.5 text-[10.5px] font-semibold text-accent-700 dark:bg-accent-900/40 dark:text-accent-200">
              今日 {doneCount}/{todayTasks.length}
            </span>
          </div>
          <p className="mt-0.5 whitespace-nowrap text-[11px] text-navy-400 dark:text-ink-400">{formatDateCN(today)}</p>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={handleTogglePin}
            title={pinned ? '取消置顶' : '置顶显示'}
            className={cn(
              'inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors',
              pinned
                ? 'bg-accent-500 text-white'
                : 'text-navy-400 hover:bg-navy-100 hover:text-navy-700 dark:hover:bg-ink-800 dark:hover:text-ink-100',
            )}
          >
            {pinned ? <Pin size={13} /> : <PinOff size={13} />}
          </button>
          <button
            type="button"
            onClick={() => openMainWindow()}
            title="打开 Mind 主窗口"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-navy-400 transition-colors hover:bg-navy-100 hover:text-navy-700 dark:hover:bg-ink-800 dark:hover:text-ink-100"
          >
            <ExternalLink size={13} />
          </button>
          <button
            type="button"
            onClick={() => closeDesktopWidget()}
            title="隐藏桌面小组件"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-navy-400 transition-colors hover:bg-danger-50 hover:text-danger-500 dark:hover:bg-danger-900/30 dark:hover:text-danger-300"
          >
            <X size={14} />
          </button>
        </div>
      </header>

      {/* 今日专注状态条 */}
      <div className="flex items-center justify-between border-b border-navy-100/80 px-3.5 py-2 text-[11.5px] dark:border-ink-800/80">
        <span className="flex items-center gap-1.5 font-medium text-navy-500 dark:text-ink-300">
          <TimerReset size={13} className="text-accent-600 dark:text-accent-300" />
          今日专注
        </span>
        <span className="font-mono text-[12.5px] font-bold text-navy-800 dark:text-ink-100">
          {formatFocusDuration(focusTotal)}
        </span>
      </div>

      {/* 每日任务列表：可直接打卡和开始/停止计时 */}
      <div className="flex-1 space-y-2 overflow-y-auto px-3 py-2.5">
        {todayTasks.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-navy-100 px-4 py-8 text-center dark:border-ink-800">
            <p className="text-[12.5px] font-semibold text-navy-500 dark:text-ink-300">今天还没有安排任务</p>
            <p className="mt-1 text-[11px] text-navy-400">可在下方直接快速添加</p>
          </div>
        ) : (
          todayTasks.map((task) => {
            const done = task.status === 'done'
            const isDailyLit = isDailyLiteratureTask(task)
            const project = projects.find((p) => p.id === task.projectId)
            const toneHex = isDailyLit ? DAILY_LIT_COLOR : resolveProjectColor(project?.color ?? 'slate').hex
            const isRunning = isTaskFocusing(taskFocusTimer, task.id)
            const recordedSeconds = taskFocusSessions
              .filter((s) => s.taskId === task.id && s.date === today)
              .reduce((sum, s) => sum + s.durationSeconds, 0)
            const totalSeconds =
              recordedSeconds + (isRunning ? runningFocusSecondsForTask(taskFocusTimer, task.id, now.getTime()) : 0)

            return (
              <div
                key={task.id}
                className={cn(
                  'today-task flex items-center gap-2 rounded-xl border px-2.5 py-2 transition-all',
                  done && 'opacity-75 dark:opacity-90',
                )}
                style={
                  {
                    '--task-color': toneHex,
                    '--task-tint': withAlpha(toneHex, '24'),
                    borderColor: isRunning ? toneHex : withAlpha(toneHex, '44'),
                    borderLeft: `3px solid ${toneHex}`,
                  } as CSSProperties
                }
              >
                <button
                  type="button"
                  onClick={() => toggleTaskDone(task.id)}
                  title={done ? '取消打卡' : '打卡完成'}
                  className="shrink-0 text-navy-500 transition-colors hover:text-accent-600 dark:text-white/90 dark:hover:text-white"
                >
                  {done ? <CheckCircle2 size={16} className="text-accent-600 dark:text-white" /> : <Circle size={16} />}
                </button>

                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      'truncate text-[12.5px] font-semibold text-navy-800 dark:text-white',
                      done && 'line-through dark:text-white/85',
                    )}
                    title={task.title}
                  >
                    {task.title}
                  </p>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-navy-500 dark:text-white/85">
                    <span>{SLOT_LABEL[task.slot]}</span>
                    {isDailyLit ? (
                      <>
                        <span>·</span>
                        <span className="truncate">每日必做</span>
                      </>
                    ) : project ? (
                      <>
                        <span>·</span>
                        <span className="truncate">{project.code || project.name}</span>
                      </>
                    ) : null}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => toggleTaskFocus(task.id)}
                  title={isRunning ? '停止计时' : '开始计时'}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors',
                    isRunning
                      ? 'border-danger-500 bg-danger-500 text-white shadow-sm'
                      : 'border-navy-200 bg-white/90 text-navy-700 hover:bg-white dark:border-white/70 dark:bg-white/95 dark:text-navy-900 dark:hover:bg-white',
                  )}
                >
                  {isRunning ? <Square size={10} fill="currentColor" /> : <Play size={10} fill="currentColor" />}
                  {isRunning
                    ? formatSeconds(totalSeconds)
                    : totalSeconds >= 60
                      ? formatDuration(Math.round(totalSeconds / 60))
                      : totalSeconds > 0
                        ? `${totalSeconds}s`
                        : '开始'}
                </button>
              </div>
            )
          })
        )}
      </div>

      {/* 底部快速添加 + 右下角缩放手柄 */}
      <div className="relative border-t border-navy-100 bg-navy-50/40 px-3 py-2.5 dark:border-ink-800 dark:bg-ink-900/60">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleQuickAdd()
            }}
            placeholder="快速添加今日任务，回车确认"
            className="min-w-0 flex-1 rounded-lg border border-navy-100 bg-white px-2.5 py-1.5 text-[12px] text-navy-800 placeholder:text-navy-300 focus:border-accent-400 focus:outline-none dark:border-ink-700 dark:bg-ink-950 dark:text-ink-100 dark:placeholder:text-ink-500"
          />
          <button
            type="button"
            onClick={handleQuickAdd}
            disabled={!quickTitle.trim()}
            title="添加任务"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-navy-800 text-white transition-opacity disabled:opacity-40 dark:bg-accent-500"
          >
            <Plus size={14} />
          </button>
        </div>
        <div
          onMouseDown={(event) => {
            if (event.button === 0) startDesktopWidgetResize()
          }}
          title="拖动调整窗口大小"
          className="absolute bottom-0.5 right-0.5 h-3.5 w-3.5 cursor-nwse-resize opacity-45 hover:opacity-90"
          style={{
            backgroundImage:
              'linear-gradient(135deg, transparent 45%, currentColor 45%, currentColor 55%, transparent 55%, transparent 72%, currentColor 72%, currentColor 82%, transparent 82%)',
          }}
        />
      </div>
    </div>
  )
}
