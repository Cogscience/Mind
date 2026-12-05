import { ClipboardPaste, Plus } from 'lucide-react'
import { useState } from 'react'
import type { SlotId, Task } from '../../types'
import {
  SLOT_LABEL,
  SLOT_ORDER,
  SLOT_TIME_HINT,
  WEEKDAY_CN,
  formatDateShort,
  fromISODate,
  isToday,
  weekDays,
} from '../../lib/date'
import { cn } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'
import { Badge, IconButton, Progress } from '../ui'
import { WeekTaskBlock } from './WeekTaskBlock'

const GRID = 'grid grid-cols-[88px_repeat(7,minmax(0,1fr))]'

/**
 * 周视图：一周 7 天 × 上午 / 下午 / 晚上 三个时段模块。
 * 每个格子里可以直接建任务、拖拽改期、打卡；任务块整块使用所属项目的颜色。
 */
export function WeekBoard({
  viewDate,
  selectedDate,
  onSelectDate,
  onOpenTask,
  onQuickAdd,
  copiedTask,
  onCopyTask,
  onPasteTask,
}: {
  viewDate: string
  selectedDate: string
  onSelectDate: (date: string) => void
  onOpenTask: (task: Task) => void
  onQuickAdd: (date: string, slot: SlotId) => void
  copiedTask: Task | null
  onCopyTask: (task: Task) => void
  onPasteTask: (date: string, slot: SlotId) => void
}) {
  const tasks = useWorkspaceStore((s) => s.tasks)
  const projects = useWorkspaceStore((s) => s.projects)
  const reminders = useWorkspaceStore((s) => s.reminders)
  const moveTask = useWorkspaceStore((s) => s.moveTask)
  const [hover, setHover] = useState<string | null>(null)

  const days = weekDays(viewDate)
  const slotTotals = SLOT_ORDER.map((slot) =>
    days.reduce((sum, date) => sum + tasks.filter((t) => t.scheduledDate === date && t.slot === slot).length, 0),
  )
  const weekTasks = days.flatMap((date) => tasks.filter((t) => t.scheduledDate === date))
  const weekDone = weekTasks.filter((t) => t.status === 'done').length

  return (
    <div className="overflow-x-auto rounded-2xl border border-navy-100 dark:border-ink-800">
      <div className="min-w-[740px]">
      {/* 表头：7 天 */}
      <div className={cn(GRID, 'border-b-2 border-navy-100 bg-navy-50/60 dark:border-ink-700 dark:bg-ink-900/40')}>
        <div className="flex flex-col justify-end px-3 py-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-navy-400">时段</span>
          <span className="mt-0.5 whitespace-nowrap font-mono text-[10px] text-navy-400">
            {weekDone}/{weekTasks.length}
          </span>
        </div>
        {days.map((date) => {
          const dayTasks = tasks.filter((t) => t.scheduledDate === date)
          const done = dayTasks.filter((t) => t.status === 'done').length
          const dayReminders = reminders.filter((r) => r.date === date && !r.done)
          const active = date === selectedDate
          return (
            <button
              key={date}
              type="button"
              onClick={() => onSelectDate(date)}
              className={cn(
                'border-l border-navy-100 px-2.5 py-2 text-left transition-colors dark:border-ink-800',
                isToday(date)
                  ? 'bg-accent-50/70 dark:bg-accent-900/20'
                  : 'hover:bg-navy-50/70 dark:hover:bg-ink-900/50',
                active && 'ring-1 ring-inset ring-navy-700 dark:ring-ink-400',
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-baseline gap-1.5">
                  <span
                    className={cn(
                      'text-[13px] font-bold',
                      isToday(date) ? 'text-navy-900 dark:text-ink-50' : 'text-navy-700 dark:text-ink-200',
                    )}
                  >
                    {WEEKDAY_CN[fromISODate(date).getDay()]}
                  </span>
                  <span className="font-mono text-[10.5px] text-navy-400">{formatDateShort(date)}</span>
                </span>
                {isToday(date) ? (
                  <Badge className="border-accent-200 bg-accent-100 px-1.5 text-accent-700 dark:border-accent-800 dark:bg-accent-900/40 dark:text-accent-100">
                    今天
                  </Badge>
                ) : null}
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <Progress
                  value={dayTasks.length ? (done / dayTasks.length) * 100 : 0}
                  className="h-1 flex-1"
                  barClassName="bg-accent-500"
                />
                <span className="shrink-0 font-mono text-[10px] text-navy-400">
                  {done}/{dayTasks.length}
                </span>
              </div>
              {dayReminders.length > 0 ? (
                <p
                  className="mt-1 truncate text-[10px] text-gold-600 dark:text-gold-300"
                  title={dayReminders.map((r) => `${r.time ?? ''} ${r.title}`).join('\n')}
                >
                  ⏰ {dayReminders[0].time ? `${dayReminders[0].time} ` : ''}
                  {dayReminders[0].title}
                  {dayReminders.length > 1 ? ` +${dayReminders.length - 1}` : ''}
                </p>
              ) : null}
            </button>
          )
        })}
      </div>

      {/* 三个时段模块：上午 / 下午 / 晚上 */}
      {SLOT_ORDER.map((slot, slotIndex) => (
        <div
          key={slot}
          className={cn(
            GRID,
            slotIndex > 0 && 'border-t-2 border-navy-100 dark:border-ink-700',
          )}
        >
          <div className="flex flex-col gap-1 border-r border-navy-100 px-3 py-3 dark:border-ink-800">
            <span className="text-[13px] font-bold text-navy-800 dark:text-ink-100">{SLOT_LABEL[slot]}</span>
            <span className="font-mono text-[10.5px] text-navy-400">{SLOT_TIME_HINT[slot]}</span>
            <span className="whitespace-nowrap text-[10px] text-navy-400">本周 {slotTotals[slotIndex]} 项</span>
            <IconButton
              title={`在${SLOT_LABEL[slot]}批量新建任务`}
              className="mt-1 h-6 w-6 self-start"
              onClick={() => onQuickAdd(selectedDate, slot)}
            >
              <Plus size={13} />
            </IconButton>
          </div>

          {days.map((date) => {
            const slotTasks = tasks
              .filter((t) => t.scheduledDate === date && t.slot === slot)
              .sort((a, b) => a.order - b.order)
            const key = `${date}::${slot}`
            const isHover = hover === key
            return (
              <div
                key={key}
                data-calendar-cell={key}
                onDragOver={(event) => {
                  event.preventDefault()
                  setHover(key)
                }}
                onDragLeave={() => setHover((current) => (current === key ? null : current))}
                onDrop={(event) => {
                  event.preventDefault()
                  const taskId = event.dataTransfer.getData('text/plain')
                  if (taskId) moveTask(taskId, date, slot)
                  setHover(null)
                }}
                onClick={() => onSelectDate(date)}
                className={cn(
                  'group relative min-h-[152px] border-l border-navy-100 px-2 py-2 transition-colors dark:border-ink-800',
                  isToday(date) && 'bg-accent-50/40 dark:bg-accent-900/10',
                  isHover && 'bg-accent-50/70 ring-2 ring-inset ring-accent-400/60 dark:bg-accent-900/30',
                )}
              >
                <div className="mb-1.5 flex items-center justify-end gap-0.5">
                  {copiedTask ? (
                    <IconButton
                      title={`粘贴任务「${copiedTask.title}」`}
                      data-calendar-paste
                      className="h-6 w-6 text-accent-600 hover:bg-accent-50 hover:text-accent-700 dark:text-accent-300 dark:hover:bg-accent-900/30"
                      onClick={(event) => {
                        event.stopPropagation()
                        onPasteTask(date, slot)
                      }}
                    >
                      <ClipboardPaste size={12} />
                    </IconButton>
                  ) : null}
                  <IconButton
                    title={`在${SLOT_LABEL[slot]}新建任务`}
                    className="h-6 w-6 opacity-0 transition-opacity group-hover:opacity-100"
                    onClick={(event) => {
                      event.stopPropagation()
                      onQuickAdd(date, slot)
                    }}
                  >
                    <Plus size={13} />
                  </IconButton>
                </div>

                <div className="space-y-1.5">
                  {slotTasks.map((task) => (
                    <WeekTaskBlock
                      key={task.id}
                      task={task}
                      project={projects.find((p) => p.id === task.projectId)}
                      onOpen={onOpenTask}
                      onCopy={onCopyTask}
                    />
                  ))}
                  {slotTasks.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-navy-100 py-3 text-center text-[10.5px] text-navy-300 dark:border-ink-800 dark:text-ink-600">
                      暂无任务
                    </p>
                  ) : null}
                </div>

              </div>
            )
          })}
        </div>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-navy-100 bg-navy-50/50 px-3 py-2 text-[11px] text-navy-400 dark:border-ink-700 dark:bg-ink-900/40">
        <span>任务块颜色 = 所属项目的颜色（未归属项目为灰蓝）；拖拽任务块可换天或换时段</span>
        <span className="font-mono">
          本周 {weekTasks.length} 项 · 完成 {weekDone}
        </span>
      </div>
      </div>
    </div>
  )
}

