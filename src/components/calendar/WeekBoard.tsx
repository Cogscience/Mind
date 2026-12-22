import { CheckCircle2, Circle, ClipboardPaste, Flag, Plus } from 'lucide-react'
import { useState } from 'react'
import type { SlotId, Task } from '../../types'
import {
  SLOT_LABEL,
  SLOT_ORDER,
  SLOT_TIME_HINT,
  WEEKDAY_CN,
  WEEKDAY_SHORT_CN,
  diffDays,
  formatDateShort,
  fromISODate,
  isToday,
  todayISO,
  weekDays,
} from '../../lib/date'
import { cn, resolveProjectColor } from '../../lib/utils'
import { tasksForDateWithDailyLit } from '../../lib/dailyLiterature'
import { useWorkspaceStore } from '../../store/workspace'
import { Badge, Dot, IconButton, Progress } from '../ui'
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
  const toggleTaskDone = useWorkspaceStore((s) => s.toggleTaskDone)
  const [hover, setHover] = useState<string | null>(null)
  const [mobileMode, setMobileMode] = useState<'day' | 'agenda'>('day')

  const today = todayISO()
  const days = weekDays(viewDate)
  const todayIndex = days.findIndex((d) => isToday(d))
  const activeDate = days.includes(selectedDate) ? selectedDate : (days.find((d) => isToday(d)) ?? days[0])
  const weekTasks = days.flatMap((date) => tasksForDateWithDailyLit(tasks, date))
  const weekDone = weekTasks.filter((t) => t.status === 'done').length
  const weekDeadlineTasks = days.flatMap((date) =>
    tasks.filter((t) => !t.scheduledDate && t.dueDate === date),
  )

  const activeDayTasks = tasksForDateWithDailyLit(tasks, activeDate)
  const activeDayDeadlines = tasks.filter((t) => !t.scheduledDate && t.dueDate === activeDate)
  const activeDayDone = activeDayTasks.filter((t) => t.status === 'done').length
  const activeDayReminders = reminders.filter((r) => r.date === activeDate && !r.done)

  return (
    <>
      {/* 手机端专属周视图：顶部 7 天一览切换 + 单日/本周清单模式（无需横向滚动，不影响电脑端） */}
      <div className="space-y-3 lg:hidden">
        {/* 7 天快捷切换条 */}
        <div className="grid grid-cols-7 gap-1 rounded-2xl border border-navy-100 bg-navy-50/50 p-1.5 dark:border-ink-800 dark:bg-ink-900/50">
          {days.map((date, idx) => {
            const dayTasks = tasksForDateWithDailyLit(tasks, date)
            const done = dayTasks.filter((t) => t.status === 'done').length
            const selected = date === activeDate
            const today = isToday(date)
            const dayNum = Number(date.slice(8, 10))
            return (
              <button
                key={date}
                type="button"
                onClick={() => {
                  onSelectDate(date)
                  setMobileMode('day')
                }}
                className={cn(
                  'flex flex-col items-center rounded-xl py-2 transition-colors',
                  selected
                    ? 'bg-navy-900 text-white shadow-sm dark:bg-accent-500 dark:text-white'
                    : today
                      ? 'bg-accent-50 text-accent-700 ring-1 ring-inset ring-accent-300 dark:bg-accent-900/30 dark:text-accent-200 dark:ring-accent-700'
                      : 'text-navy-600 hover:bg-white dark:text-ink-200 dark:hover:bg-ink-800',
                )}
              >
                <span className={cn('text-[10.5px] font-medium', selected ? 'text-white/80' : 'text-navy-400 dark:text-ink-400')}>
                  {WEEKDAY_SHORT_CN[idx]}
                </span>
                <span className="mt-0.5 font-mono text-[14px] font-bold leading-none">{dayNum}</span>
                <span className="mt-1.5 flex h-1.5 items-center justify-center">
                  {dayTasks.length > 0 ? (
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        done === dayTasks.length
                          ? selected
                            ? 'bg-mint-300'
                            : 'bg-mint-500'
                          : selected
                            ? 'bg-white'
                            : 'bg-accent-500',
                      )}
                    />
                  ) : null}
                </span>
              </button>
            )
          })}
        </div>

        {/* 视图切换 + 本周进度 */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-navy-100 bg-navy-50/60 p-0.5 dark:border-ink-800 dark:bg-ink-900/60">
            <button
              type="button"
              onClick={() => setMobileMode('day')}
              className={cn(
                'rounded-lg px-3 py-1 text-[12px] font-semibold transition-colors',
                mobileMode === 'day'
                  ? 'bg-white text-navy-900 shadow-sm dark:bg-ink-800 dark:text-ink-50'
                  : 'text-navy-400 dark:text-ink-400',
              )}
            >
              按日查看
            </button>
            <button
              type="button"
              onClick={() => setMobileMode('agenda')}
              className={cn(
                'rounded-lg px-3 py-1 text-[12px] font-semibold transition-colors',
                mobileMode === 'agenda'
                  ? 'bg-white text-navy-900 shadow-sm dark:bg-ink-800 dark:text-ink-50'
                  : 'text-navy-400 dark:text-ink-400',
              )}
            >
              本周总览
            </button>
          </div>
          <span className="font-mono text-[11.5px] text-navy-400">
            本周 {weekDone}/{weekTasks.length}
          </span>
        </div>

        {mobileMode === 'day' ? (
          <div className="space-y-2.5">
            {/* 选中日期头部 */}
            <div className="rounded-2xl border border-navy-100 bg-white px-3.5 py-2.5 dark:border-ink-800 dark:bg-ink-900/60">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-bold text-navy-900 dark:text-ink-50">
                    {WEEKDAY_CN[fromISODate(activeDate).getDay()]} · {formatDateShort(activeDate)}
                  </span>
                  {isToday(activeDate) ? (
                    <Badge className="border-accent-200 bg-accent-100 px-1.5 text-accent-700 dark:border-accent-800 dark:bg-accent-900/40 dark:text-accent-100">
                      今天
                    </Badge>
                  ) : null}
                </div>
                <span className="font-mono text-[11.5px] text-navy-400">
                  {activeDayDone}/{activeDayTasks.length} 完成
                </span>
              </div>
              <Progress
                value={activeDayTasks.length ? (activeDayDone / activeDayTasks.length) * 100 : 0}
                className="mt-2 h-1.5"
                barClassName="progress-aurora"
              />
              {activeDayReminders.length > 0 ? (
                <div className="mt-2 space-y-1">
                  {activeDayReminders.map((r) => (
                    <p key={r.id} className="truncate text-[11.5px] text-gold-600 dark:text-gold-300">
                      ⏰ {r.time ? `${r.time} ` : ''}
                      {r.title}
                    </p>
                  ))}
                </div>
              ) : null}
              {activeDayDeadlines.length > 0 ? (
                <div className="mt-2 space-y-1.5 border-t border-dashed border-rose-200 pt-2 dark:border-rose-400/40">
                  {activeDayDeadlines.map((task) => {
                    const project = projects.find((p) => p.id === task.projectId)
                    const palette = resolveProjectColor(project?.color)
                    const done = task.status === 'done'
                    return (
                      <div
                        key={task.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => onOpenTask(task)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            onOpenTask(task)
                          }
                        }}
                        className={cn(
                          'flex items-center gap-2 rounded-lg border border-dashed border-rose-400/90 bg-rose-50/60 px-2.5 py-1.5 text-[12px] dark:border-rose-400/70 dark:bg-rose-500/15',
                          done && 'opacity-55',
                        )}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            toggleTaskDone(task.id)
                          }}
                          className="shrink-0 text-rose-500 dark:text-rose-300"
                        >
                          {done ? <CheckCircle2 size={14} className="text-accent-500" /> : <Circle size={14} />}
                        </button>
                        <Flag size={12} className="shrink-0 text-rose-500 dark:text-rose-300" />
                        <span className={cn('min-w-0 flex-1 truncate font-semibold text-navy-800 dark:text-ink-50', done && 'line-through')}>
                          {task.title}
                        </span>
                        {project ? <Dot style={{ background: palette.hex }} /> : null}
                      </div>
                    )
                  })}
                </div>
              ) : null}
            </div>

            {/* 四个时段竖排卡片：全天紧凑减半，上午/下午/晚上抬高 */}
            {SLOT_ORDER.map((slot) => {
              const isAllDay = slot === 'allday'
              const slotTasks = tasksForDateWithDailyLit(tasks, activeDate)
                .filter((t) => t.slot === slot)
                .sort((a, b) => a.order - b.order)
              return (
                <div
                  key={slot}
                  className={cn(
                    'rounded-2xl border border-navy-100 bg-white dark:border-ink-800 dark:bg-ink-900/50',
                    isAllDay ? 'p-2.5' : 'min-h-[132px] p-3.5',
                  )}
                >
                  <div className={cn('flex items-center justify-between gap-2', isAllDay ? 'mb-1.5' : 'mb-2.5')}>
                    <div className="flex items-baseline gap-2">
                      <span className="text-[13px] font-bold text-navy-800 dark:text-ink-100">{SLOT_LABEL[slot]}</span>
                      <span className="font-mono text-[10.5px] text-navy-400">{SLOT_TIME_HINT[slot]}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      {copiedTask ? (
                        <button
                          type="button"
                          onClick={() => onPasteTask(activeDate, slot)}
                          className="inline-flex items-center gap-1 rounded-lg bg-accent-50 px-2 py-1 text-[11px] font-medium text-accent-700 dark:bg-accent-900/40 dark:text-accent-200"
                        >
                          <ClipboardPaste size={12} />
                          粘贴
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => onQuickAdd(activeDate, slot)}
                        className="inline-flex items-center gap-0.5 rounded-lg border border-navy-100 bg-navy-50/70 px-2 py-1 text-[11px] font-medium text-navy-600 dark:border-ink-700 dark:bg-ink-800 dark:text-ink-200"
                      >
                        <Plus size={12} />
                        添加
                      </button>
                    </div>
                  </div>

                  {slotTasks.length === 0 ? (
                    <p
                      className={cn(
                        'rounded-xl border border-dashed border-navy-100 text-center text-[11.5px] text-navy-300 dark:border-ink-800 dark:text-ink-500',
                        isAllDay ? 'py-1.5' : 'py-5',
                      )}
                    >
                      暂无任务
                    </p>
                  ) : (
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
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          /* 本周总览：周一到周日竖排卡片，无需横向滑动即可看完整周计划 */
          <div className="space-y-2.5">
            {days.map((date) => {
              const dayTasks = tasksForDateWithDailyLit(tasks, date)
                .sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot) || a.order - b.order)
              const done = dayTasks.filter((t) => t.status === 'done').length
              const today = isToday(date)
              return (
                <div
                  key={date}
                  className={cn(
                    'rounded-2xl border bg-white p-3 dark:bg-ink-900/50',
                    today
                      ? 'aurora-border-card border-transparent'
                      : 'border-navy-100 dark:border-ink-800',
                  )}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectDate(date)
                        setMobileMode('day')
                      }}
                      className="flex items-center gap-2 text-left"
                    >
                      <span className="text-[13.5px] font-bold text-navy-900 dark:text-ink-50">
                        {WEEKDAY_CN[fromISODate(date).getDay()]}
                      </span>
                      <span className="font-mono text-[11.5px] text-navy-400">{formatDateShort(date)}</span>
                      {today ? (
                        <Badge className="border-accent-200 bg-accent-100 px-1.5 text-accent-700 dark:border-accent-800 dark:bg-accent-900/40 dark:text-accent-100">
                          今天
                        </Badge>
                      ) : null}
                    </button>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-navy-400">
                        {done}/{dayTasks.length}
                      </span>
                      <button
                        type="button"
                        onClick={() => onQuickAdd(date, 'allday')}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-navy-100 text-navy-500 dark:border-ink-700 dark:text-ink-300"
                        title="快速添加任务"
                      >
                        <Plus size={12} />
                      </button>
                    </div>
                  </div>

                  {dayTasks.length === 0 ? (
                    <p className="text-[11.5px] text-navy-300 dark:text-ink-500">暂无安排</p>
                  ) : (
                    <div className="space-y-1.5">
                      {dayTasks.map((task) => (
                        <div key={task.id} className="flex items-stretch gap-1.5">
                          <span className="flex w-9 shrink-0 items-center justify-center rounded-lg bg-navy-50 text-[10.5px] font-medium text-navy-400 dark:bg-ink-800 dark:text-ink-400">
                            {SLOT_LABEL[task.slot]}
                          </span>
                          <div className="min-w-0 flex-1">
                            <WeekTaskBlock
                              task={task}
                              project={projects.find((p) => p.id === task.projectId)}
                              onOpen={onOpenTask}
                              onCopy={onCopyTask}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* 电脑端原样保留：7 天 × 4 时段网格 */}
      <div className="hidden overflow-x-auto rounded-2xl border border-navy-100 dark:border-ink-800 lg:block">
        <div className="relative min-w-[740px]">
          {todayIndex !== -1 ? (
            <div
              aria-hidden="true"
              className="aurora-border-overlay inset-y-0 z-20"
              style={{
                left: `calc(88px + (100% - 88px) * ${todayIndex} / 7)`,
                width: 'calc((100% - 88px) / 7)',
              }}
            />
          ) : null}
      {/* 表头：7 天 */}
      <div className={cn(GRID, 'border-b-2 border-navy-100 bg-navy-50/60 dark:border-ink-700 dark:bg-ink-900/40')}>
        <div className="flex flex-col justify-end px-3 py-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-navy-400">时段</span>
          <span className="mt-0.5 whitespace-nowrap font-mono text-[10px] text-navy-400">
            {weekDone}/{weekTasks.length}
          </span>
        </div>
        {days.map((date) => {
          const dayTasks = tasksForDateWithDailyLit(tasks, date)
          const done = dayTasks.filter((t) => t.status === 'done').length
          const dayReminders = reminders.filter((r) => r.date === date && !r.done)
          const active = date === selectedDate
          return (
            <button
              key={date}
              type="button"
              onClick={() => onSelectDate(date)}
              className={cn(
                'border-l border-navy-100 px-2.5 py-2 text-left transition-colors hover:bg-navy-50/70 dark:border-ink-800 dark:hover:bg-ink-900/50',
                active && !isToday(date) && 'ring-1 ring-inset ring-navy-700 dark:ring-ink-400',
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="flex items-baseline gap-1.5">
                  <span
                    className={cn(
                      'text-[13px] font-bold',
                      isToday(date) ? 'text-navy-900 dark:text-white' : 'text-navy-700 dark:text-ink-200',
                    )}
                  >
                    {WEEKDAY_CN[fromISODate(date).getDay()]}
                  </span>
                  <span className="font-mono text-[10.5px] text-navy-400">{formatDateShort(date)}</span>
                </span>
                {isToday(date) ? (
                  <Badge className="border-accent-500 bg-accent-500 px-1.5 text-white dark:border-white/40 dark:bg-white/20 dark:text-white">
                    今天
                  </Badge>
                ) : null}
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <Progress
                  value={dayTasks.length ? (done / dayTasks.length) * 100 : 0}
                  className="h-1 flex-1"
                  barClassName="progress-aurora"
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

      {/* 独立 DDL 截止行：仅当本周有「仅设截止日期」的长期任务时出现，用红色虚线旗标彻底区别于下方时段任务 */}
      {weekDeadlineTasks.length > 0 ? (
        <div className={cn(GRID, 'border-b-2 border-dashed border-rose-200 bg-rose-50/30 dark:border-rose-500/35 dark:bg-rose-500/[0.06]')}>
          <div className="flex items-center border-r border-navy-100 px-3 py-2 dark:border-ink-800">
            <span className="inline-flex items-center gap-1 text-[13px] font-bold text-rose-600 dark:text-rose-300">
              <Flag size={13} />
              截止
            </span>
          </div>
          {days.map((date) => {
            const dayDeadlines = tasks.filter((t) => !t.scheduledDate && t.dueDate === date)
            return (
              <div
                key={`ddl-${date}`}
                onClick={() => onSelectDate(date)}
                className="border-l border-navy-100 px-2 py-2 dark:border-ink-800"
              >
                {dayDeadlines.length > 0 ? (
                  <div className="space-y-1.5">
                    {dayDeadlines.map((task) => {
                      const project = projects.find((p) => p.id === task.projectId)
                      const palette = resolveProjectColor(project?.color)
                      const done = task.status === 'done'
                      const overdue = !done && diffDays(date, today) < 0
                      return (
                        <div
                          key={task.id}
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation()
                            onOpenTask(task)
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              onOpenTask(task)
                            }
                          }}
                          className={cn(
                            'group cursor-pointer rounded-lg border-[1.5px] border-dashed px-2 py-1.5 transition-all hover:shadow-sm',
                            done
                              ? 'border-navy-200 bg-white/70 opacity-60 dark:border-ink-700 dark:bg-ink-900/60'
                              : overdue
                                ? 'border-rose-500 bg-rose-50 dark:border-rose-400 dark:bg-rose-500/20'
                                : 'border-rose-400/90 bg-white hover:border-rose-500 dark:border-rose-400/70 dark:bg-ink-950/90 dark:hover:border-rose-300',
                          )}
                        >
                          <div className="mb-0.5 flex items-center justify-between gap-1">
                            <span className="inline-flex items-center gap-1 font-mono text-[9.5px] font-extrabold tracking-wide text-rose-600 dark:text-rose-300">
                              <Flag size={10} />
                              {overdue ? '已逾期' : 'DDL'}
                            </span>
                            {project ? (
                              <span className="inline-flex min-w-0 items-center gap-1 text-[9.5px] text-navy-500 dark:text-ink-300">
                                <Dot style={{ background: palette.hex }} />
                                <span className="truncate">{project.code || project.name}</span>
                              </span>
                            ) : null}
                          </div>
                          <div className="flex items-start gap-1.5">
                            <button
                              type="button"
                              title={done ? '取消完成' : '勾选完成'}
                              onClick={(e) => {
                                e.stopPropagation()
                                toggleTaskDone(task.id)
                              }}
                              className="mt-0.5 shrink-0 text-rose-400 transition-colors hover:text-accent-500 dark:text-rose-300"
                            >
                              {done ? <CheckCircle2 size={13} className="text-accent-500" /> : <Circle size={13} />}
                            </button>
                            <span
                              className={cn(
                                'line-clamp-2 text-[11.5px] font-bold leading-snug text-navy-800 dark:text-ink-50',
                                done && 'line-through text-navy-400 dark:text-ink-400',
                              )}
                            >
                              {task.title}
                            </span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      ) : null}

      {/* 四个时段模块：全天高度减半，上午 / 下午 / 晚上抬高 */}
      {SLOT_ORDER.map((slot, slotIndex) => {
        const isAllDay = slot === 'allday'
        return (
          <div
            key={slot}
            className={cn(
              GRID,
              slotIndex > 0 && 'border-t-2 border-navy-100 dark:border-ink-700',
            )}
          >
            <div
              className={cn(
                'flex flex-col border-r border-navy-100 px-3 dark:border-ink-800',
                isAllDay ? 'justify-center gap-0.5 py-2' : 'gap-1 py-3.5',
              )}
            >
              <span className="text-[13px] font-bold text-navy-800 dark:text-ink-100">{SLOT_LABEL[slot]}</span>
              <span className="font-mono text-[10.5px] text-navy-400">{SLOT_TIME_HINT[slot]}</span>
            </div>

            {days.map((date) => {
              const slotTasks = tasksForDateWithDailyLit(tasks, date)
                .filter((t) => t.slot === slot)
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
                    'group relative border-l border-navy-100 px-2 transition-colors dark:border-ink-800',
                    isAllDay ? 'flex min-h-[72px] flex-col justify-center py-1.5' : 'min-h-[192px] py-2.5',
                    isHover &&
                      'bg-accent-100/80 ring-2 ring-inset ring-accent-400/70 dark:bg-white/[0.16] dark:ring-white/50',
                  )}
                >
                  <div
                    className={cn(
                      'flex items-center justify-end gap-0.5',
                      isAllDay ? 'absolute right-1.5 top-1 z-10' : 'mb-1.5',
                    )}
                  >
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
                      <p
                        className={cn(
                          'rounded-lg border border-dashed border-navy-100 text-center text-[10.5px] text-navy-300 dark:border-ink-800 dark:text-ink-600',
                          isAllDay ? 'py-2' : 'py-4',
                        )}
                      >
                        暂无任务
                      </p>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>
        )
      })}
      </div>
    </div>
    </>
  )
}

