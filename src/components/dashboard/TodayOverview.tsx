import { useClock } from '../../hooks/useClock'
import { formatClock, formatDateCN, greetingByHour, todayISO } from '../../lib/date'
import { checkInStreak, weekStats } from '../../lib/stats'
import { startOfWeek } from '../../lib/date'
import { useWorkspaceStore } from '../../store/workspace'
import { Card, CardHeader, StatCard } from '../ui'

export function TodayOverview() {
  const now = useClock()
  const tasks = useWorkspaceStore((s) => s.tasks)
  const checkIns = useWorkspaceStore((s) => s.checkIns)
  const settings = useWorkspaceStore((s) => s.settings)

  const today = todayISO()
  const dayTasks = tasks.filter((t) => t.scheduledDate === today)
  const doneToday = dayTasks.filter((t) => t.status === 'done').length
  const week = weekStats(tasks, startOfWeek(today))
  const streak = checkInStreak(tasks, checkIns)
  return (
    <Card className="flex h-full flex-col">
      <CardHeader
        title="总览首页"
        subtitle="计划一下今天该做什么吧。"
        action={
          <div className="text-right">
            <p className="text-[12.5px] font-semibold text-navy-700 dark:text-ink-100">{formatDateCN(today)}</p>
            <p className="font-mono text-[12px] text-navy-400">{formatClock(now)}</p>
          </div>
        }
      />

      <p className="mb-4 text-[13px] text-navy-500 dark:text-ink-300">
        {greetingByHour(now.getHours())}，{settings.userName}。今天安排 {dayTasks.length} 件事，已完成 {doneToday} 件。
      </p>

      <div className="my-auto grid grid-cols-2 gap-3">
        <StatCard label="任务总量" value={dayTasks.length} hint={`今日日程任务`} />
        <StatCard label="任务完成" value={doneToday} tone="accent" hint={`完成率 ${dayTasks.length ? Math.round((doneToday / dayTasks.length) * 100) : 0}%`} />
        <StatCard label="本周完成率" value={`${week.rate}%`} hint={`${week.done} / ${week.total} 项`} />
        <StatCard label="连续打卡" value={streak} tone="gold" hint="天（含任务完成）" />
      </div>
    </Card>
  )
}

