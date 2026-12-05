import { CheckCircle2, ChevronLeft, ChevronRight, Clock, NotebookPen } from 'lucide-react'
import { useMemo, useState } from 'react'
import { addDays, startOfWeek, todayISO, WEEKDAY_SHORT_CN } from '../../lib/date'
import { formatFocusDuration, runningFocusSecondsForDate } from '../../lib/focus'
import { dayStats } from '../../lib/stats'
import { cn, percent } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'
import { Badge, Button, Card, CardHeader, IconButton, Progress } from '../ui'

function formatShortDate(iso: string): string {
  return `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`
}

export function WeeklySummaryPanel({ now }: { now: Date }) {
  const tasks = useWorkspaceStore((s) => s.tasks)
  const taskFocusSessions = useWorkspaceStore((s) => s.taskFocusSessions)
  const taskFocusTimer = useWorkspaceStore((s) => s.taskFocusTimer)
  const weeklySummaries = useWorkspaceStore((s) => s.weeklySummaries)
  const setWeeklySummary = useWorkspaceStore((s) => s.setWeeklySummary)

  const today = todayISO()
  const currentWeekStart = startOfWeek(today)
  const [weekStart, setWeekStart] = useState(currentWeekStart)

  const isCurrentWeek = weekStart === currentWeekStart
  const weekEnd = addDays(weekStart, 6)
  const noteText = weeklySummaries[weekStart] ?? ''

  const days = useMemo(() => {
    const nowMs = now.getTime()
    return Array.from({ length: 7 }, (_, index) => {
      const date = addDays(weekStart, index)
      const taskStat = dayStats(tasks, date)

      let focusSeconds = taskFocusSessions
        .filter((session) => session.date === date)
        .reduce((sum, session) => sum + session.durationSeconds, 0)

      focusSeconds += runningFocusSecondsForDate(taskFocusTimer, date, nowMs)

      return {
        date,
        weekday: `周${WEEKDAY_SHORT_CN[index]}`,
        shortDate: formatShortDate(date),
        isToday: date === today,
        totalTasks: taskStat.total,
        doneTasks: taskStat.done,
        rate: taskStat.rate,
        focusSeconds,
      }
    })
  }, [weekStart, tasks, taskFocusSessions, taskFocusTimer, now, today])

  const weekTaskTotal = days.reduce((sum, day) => sum + day.totalTasks, 0)
  const weekTaskDone = days.reduce((sum, day) => sum + day.doneTasks, 0)
  const weekTaskRate = percent(weekTaskDone, weekTaskTotal)
  const weekFocusTotal = days.reduce((sum, day) => sum + day.focusSeconds, 0)
  const maxDayFocus = Math.max(1, ...days.map((day) => day.focusSeconds))

  return (
    <Card>
      <CardHeader
        title={
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span>周总结</span>
            <span className="font-mono text-[14px] font-bold text-navy-800 dark:text-ink-100">
              {weekStart} 至 {weekEnd}
            </span>
          </div>
        }
        action={
          <div className="flex items-center gap-1.5">
            {!isCurrentWeek ? (
              <Button variant="ghost" size="xs" onClick={() => setWeekStart(currentWeekStart)}>
                回到本周
              </Button>
            ) : null}
            <IconButton title="上一周" onClick={() => setWeekStart((w) => addDays(w, -7))}>
              <ChevronLeft size={16} />
            </IconButton>
            <IconButton title="下一周" onClick={() => setWeekStart((w) => addDays(w, 7))}>
              <ChevronRight size={16} />
            </IconButton>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 左侧：周一到周日任务完成情况与专注时长统计 */}
        <div className="flex flex-col gap-3 lg:col-span-7">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-navy-100 bg-navy-50/40 px-3.5 py-2.5 dark:border-ink-800 dark:bg-ink-900/50">
              <div className="flex items-center justify-between text-[11.5px] font-medium text-navy-500 dark:text-ink-300">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 size={13} className="text-mint-600 dark:text-mint-300" />
                  本周任务完成
                </span>
                <Badge className="border-mint-200 bg-mint-50 text-mint-700 dark:border-mint-800 dark:bg-mint-900/30 dark:text-mint-200">
                  {weekTaskRate}%
                </Badge>
              </div>
              <p className="mt-1 font-mono text-[18px] font-black text-navy-900 dark:text-ink-50">
                {weekTaskDone} <span className="text-[12.5px] font-semibold text-navy-400">/ {weekTaskTotal} 项</span>
              </p>
            </div>

            <div className="rounded-xl border border-navy-100 bg-navy-50/40 px-3.5 py-2.5 dark:border-ink-800 dark:bg-ink-900/50">
              <div className="flex items-center justify-between text-[11.5px] font-medium text-navy-500 dark:text-ink-300">
                <span className="flex items-center gap-1.5">
                  <Clock size={13} className="text-accent-600 dark:text-accent-300" />
                  本周专注总计
                </span>
                <span className="text-[11px] text-navy-400">
                  日均 {formatFocusDuration(Math.round(weekFocusTotal / 7))}
                </span>
              </div>
              <p className="mt-1 font-mono text-[18px] font-black text-navy-900 dark:text-ink-50">
                {formatFocusDuration(weekFocusTotal)}
              </p>
            </div>
          </div>

          <div className="divide-y divide-navy-100/80 rounded-xl border border-navy-100 bg-white dark:divide-ink-800/80 dark:border-ink-800 dark:bg-ink-900/40">
            {days.map((day) => {
              const focusPercent = day.focusSeconds > 0 ? Math.max(6, Math.round((day.focusSeconds / maxDayFocus) * 100)) : 0
              return (
                <div
                  key={day.date}
                  className={cn(
                    'grid grid-cols-[62px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 px-2.5 py-2 text-[11.5px] sm:grid-cols-[74px_minmax(0,1fr)_minmax(0,1fr)] sm:gap-3 sm:px-3.5 sm:text-[12px]',
                    day.isToday && 'bg-accent-50/60 dark:bg-accent-900/15',
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        'font-bold',
                        day.isToday ? 'text-accent-700 dark:text-accent-200' : 'text-navy-700 dark:text-ink-100',
                      )}
                    >
                      {day.weekday}
                    </span>
                    <span className="font-mono text-[11px] text-navy-400">{day.shortDate}</span>
                  </div>

                  {/* 任务完成进度 */}
                  <div className="flex min-w-0 items-center gap-2">
                    <Progress
                      value={day.totalTasks > 0 ? day.rate : 0}
                      className="h-1.5 flex-1"
                      barClassName={day.totalTasks > 0 && day.doneTasks === day.totalTasks ? 'bg-mint-500' : 'bg-navy-600 dark:bg-accent-400'}
                    />
                    <span className="w-[54px] shrink-0 text-right font-mono text-[11px] text-navy-500 dark:text-ink-300">
                      {day.totalTasks > 0 ? `${day.doneTasks}/${day.totalTasks}` : '0/0'}
                    </span>
                  </div>

                  {/* 专注时长进度 */}
                  <div className="flex min-w-0 items-center gap-2">
                    <Progress
                      value={focusPercent}
                      className="h-1.5 flex-1"
                      barClassName="bg-accent-500"
                    />
                    <span className="w-[74px] shrink-0 text-right font-mono text-[11px] text-navy-500 dark:text-ink-300">
                      {day.focusSeconds > 0 ? formatFocusDuration(day.focusSeconds) : '0分钟'}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* 右侧：可编辑的周总结文本区 */}
        <div className="flex flex-col rounded-xl border border-navy-100 bg-navy-50/30 p-3.5 dark:border-ink-800 dark:bg-ink-900/40 lg:col-span-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[12.5px] font-bold text-navy-800 dark:text-ink-100">
              <NotebookPen size={14} className="text-accent-600 dark:text-accent-300" />
              本周总结与复盘
            </span>
            <span className="text-[11px] text-navy-400">
              {noteText.length > 0 ? `${noteText.length} 字 · 自动保存` : '自动保存至本地'}
            </span>
          </div>
          <textarea
            value={noteText}
            onChange={(event) => setWeeklySummary(weekStart, event.target.value)}
            placeholder="写下这周的主要进展、完成的成果、遇到的问题或下周改进计划…"
            aria-label="本周总结编辑区"
            className="min-h-[230px] w-full flex-1 resize-y rounded-xl border border-navy-100 bg-white px-3.5 py-2.5 text-[13px] leading-relaxed text-navy-800 placeholder:text-navy-300 focus:border-accent-400 focus:outline-none focus:ring-2 focus:ring-accent-500/20 dark:border-ink-800 dark:bg-ink-950/70 dark:text-ink-100 dark:placeholder:text-ink-500"
          />
        </div>
      </div>
    </Card>
  )
}
