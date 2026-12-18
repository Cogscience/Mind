import type { DailyCheckIn, LearningItem, PomodoroSession, Task } from '../types'
import { tasksForDateWithDailyLit } from './dailyLiterature'
import { addDays, diffDays, isoWeekLabel, monthKey, monthLabel, startOfWeek, toLocalDate, todayISO } from './date'
import { percent } from './utils'

export interface PeriodStats {
  total: number
  done: number
  rate: number
}

/** 某天的任务（按排期日期，自动包含每日固定「文献阅读」） */
export function tasksOnDate(tasks: Task[], date: string): Task[] {
  return tasksForDateWithDailyLit(tasks, date)
}

/** 某天某时段的任务 */
export function tasksInSlot(tasks: Task[], date: string, slot: Task['slot']): Task[] {
  return tasks
    .filter((t) => t.scheduledDate === date && t.slot === slot)
    .sort((a, b) => a.order - b.order)
}

export function summarize(tasks: Task[]): PeriodStats {
  const total = tasks.length
  const done = tasks.filter((t) => t.status === 'done').length
  return { total, done, rate: percent(done, total) }
}

/** 某天完成率（排除已跳过的任务） */
export function dayStats(tasks: Task[], date: string): PeriodStats {
  const dayTasks = tasksOnDate(tasks, date).filter((t) => t.status !== 'skipped')
  return summarize(dayTasks)
}

/** 本周（周一开始）统计 */
export function weekStats(tasks: Task[], weekStart: string): PeriodStats {
  const days = new Set(Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)))
  const inWeek = tasks.filter((t) => t.scheduledDate && days.has(t.scheduledDate) && t.status !== 'skipped')
  return summarize(inWeek)
}

/** 最近 n 天每天完成的任务数 + 专注分钟（仪表盘图表用） */
export function dailySeries(
  tasks: Task[],
  checkIns: Record<string, DailyCheckIn>,
  days = 7,
  endDate = todayISO(),
): Array<{ date: string; label: string; completed: number; focusMinutes: number }> {
  const out: Array<{ date: string; label: string; completed: number; focusMinutes: number }> = []
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = addDays(endDate, -i)
    const completed = tasks.filter((t) => toLocalDate(t.completedAt) === date).length
    out.push({
      date,
      label: `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`,
      completed,
      focusMinutes: checkIns[date]?.focusMinutes ?? 0,
    })
  }
  return out
}

/** 连续打卡天数：当天有考勤打卡或完成了任务即算打卡 */
export function checkInStreak(tasks: Task[], checkIns: Record<string, DailyCheckIn>, today = todayISO()): number {
  const active = (date: string) =>
    (checkIns[date]?.attendance.length ?? 0) > 0 ||
    (checkIns[date]?.completedTaskIds.length ?? 0) > 0 ||
    tasks.some((t) => toLocalDate(t.completedAt) === date)

  let streak = 0
  let cursor = active(today) ? today : addDays(today, -1)
  // 今天还没打卡时，从昨天开始算，避免早上就把连续记录清零
  if (!active(today) && !active(cursor)) return 0
  while (active(cursor)) {
    streak += 1
    cursor = addDays(cursor, -1)
  }
  return streak
}

export interface HeatmapCell {
  date: string
  count: number
  focusMinutes: number
  hasCheckIn: boolean
  level: number
}

export interface HeatmapColumn {
  weekStart: string
  cells: HeatmapCell[]
  showMonthLabel: boolean
  monthLabel: string
}

/** GitHub 风格热力图数据：列 = 周（周一开始），行 = 周一…周日 */
export function buildHeatmap(
  tasks: Task[],
  checkIns: Record<string, DailyCheckIn>,
  weekStart: string,
  weeks = 26,
): HeatmapColumn[] {
  const countByDate = new Map<string, number>()
  tasks.forEach((t) => {
    const d = toLocalDate(t.completedAt)
    if (!d) return
    countByDate.set(d, (countByDate.get(d) ?? 0) + 1)
  })

  const columns: HeatmapColumn[] = []
  let lastMonth = ''
  for (let w = 0; w < weeks; w += 1) {
    const colStart = addDays(weekStart, w * 7)
    const cells: HeatmapCell[] = []
    for (let d = 0; d < 7; d += 1) {
      const date = addDays(colStart, d)
      const count = countByDate.get(date) ?? 0
      const checkIn = checkIns[date]
      const focusMinutes = checkIn?.focusMinutes ?? 0
      const hasCheckIn = (checkIn?.attendance.length ?? 0) > 0
      let level = 0
      if (count > 0 || hasCheckIn || focusMinutes > 0) {
        const score = count * 2 + (focusMinutes >= 60 ? 1.5 : focusMinutes >= 25 ? 1 : 0) + (hasCheckIn ? 0.5 : 0)
        level = score >= 5 ? 4 : score >= 3 ? 3 : score >= 2 ? 2 : 1
      }
      cells.push({ date, count, focusMinutes, hasCheckIn, level })
    }
    const month = monthKey(colStart)
    const showMonthLabel = month !== lastMonth
    if (showMonthLabel) lastMonth = month
    columns.push({
      weekStart: colStart,
      cells,
      showMonthLabel,
      monthLabel: showMonthLabel ? monthLabel(month) : '',
    })
  }
  return columns
}

export function learningProgress(
  items: LearningItem[],
  period: 'week' | 'month',
  buckets: number,
  today = todayISO(),
): Array<{ key: string; label: string; done: number; total: number }> {
  const keyOf = (date: string) => (period === 'week' ? isoWeekLabel(date) : monthKey(date))
  const labelOf = (date: string) =>
    period === 'week'
      ? isoWeekLabel(date).slice(5)
      : monthLabel(monthKey(date))

  const keys: string[] = []
  const labels = new Map<string, string>()
  if (period === 'week') {
    let cursor = today
    for (let i = 0; i < buckets; i += 1) {
      const k = keyOf(cursor)
      keys.unshift(k)
      labels.set(k, labelOf(cursor))
      cursor = addDays(cursor, -7)
    }
  } else {
    for (let i = buckets - 1; i >= 0; i -= 1) {
      const d = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - i, 1)
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
      const k = keyOf(iso)
      keys.unshift(k)
      labels.set(k, labelOf(iso))
    }
  }

  return keys.map((key) => {
    const inBucket = items.filter((item) => {
      const date = toLocalDate(item.completedAt) || item.targetDate
      return date ? keyOf(date) === key : false
    })
    const done = items.filter((item) => item.completedAt && keyOf(toLocalDate(item.completedAt)) === key).length
    return { key, label: labels.get(key) ?? key, done, total: inBucket.length }
  })
}

/** 今日专注统计 */
export function focusStats(
  sessions: PomodoroSession[],
  date = todayISO(),
): { minutes: number; rounds: number } {
  const today = sessions.filter((s) => s.date === date)
  return {
    minutes: today.reduce((sum, s) => sum + s.focusMinutes, 0),
    rounds: today.length,
  }
}

/** 某个项目的统计 */
export function projectStats(tasks: Task[], projectId: string): PeriodStats {
  const scoped = tasks.filter((t) => t.projectId === projectId)
  const done = scoped.filter((t) => t.status === 'done').length
  return { total: scoped.length, done, rate: percent(done, scoped.length) }
}

/**
 * 完成超过 days 天的任务：任务管理页会把它自动收起来（不再显示），
 * 但数据仍保留，打卡历史与统计不受影响。
 */
export function isCompletedExpired(task: Task, today = todayISO(), days = 2): boolean {
  if (task.status !== 'done') return false
  const completedDate = toLocalDate(task.completedAt)
  if (!completedDate) return false
  return diffDays(today, completedDate) > days
}

export interface ProjectBreakdown {
  total: number
  done: number
  inProgress: number
  todo: number
  skipped: number
  rate: number
  /** 未完成任务的预计剩余时长（分钟） */
  remainingMinutes: number
  /** 已完成任务的预计时长合计（分钟） */
  doneMinutes: number
}

/**
 * 项目下的任务分布。projectId 传 null 表示「未归属项目」的那组任务。
 * 进度 = 已完成 / 全部（不含已跳过），与首页完成率口径一致。
 */
export function projectBreakdown(tasks: Task[], projectId: string | null): ProjectBreakdown {
  const scoped = tasks.filter((t) => (t.projectId ?? null) === projectId)
  const count = (status: Task['status']) => scoped.filter((t) => t.status === status).length
  const done = count('done')
  const skipped = count('skipped')
  const counted = scoped.filter((t) => t.status !== 'skipped')
  return {
    total: scoped.length,
    done,
    inProgress: count('in_progress'),
    todo: count('todo'),
    skipped,
    rate: percent(done, counted.length),
    remainingMinutes: scoped
      .filter((t) => t.status !== 'done' && t.status !== 'skipped')
      .reduce((sum, t) => sum + t.estimatedMinutes, 0),
    doneMinutes: scoped.filter((t) => t.status === 'done').reduce((sum, t) => sum + t.estimatedMinutes, 0),
  }
}

export interface ProgressPoint {
  /** 该周起始日 YYYY-MM-DD */
  weekStart: string
  label: string
  /** 本周完成数 */
  completed: number
  /** 累计完成数 */
  cumulative: number
  /** 累计完成占当前任务总量的比例 */
  rate: number
}

/**
 * 项目进度曲线：按周统计「累计完成任务数」。
 * 用真实的 completedAt 时间戳算，早于窗口的完成量会作为基数计入。
 */
export function projectCompletionSeries(
  tasks: Task[],
  projectId: string | null,
  weeks = 8,
  endDate = todayISO(),
): ProgressPoint[] {
  const scoped = tasks.filter((t) => (t.projectId ?? null) === projectId)
  const total = scoped.filter((t) => t.status !== 'skipped').length

  const windowStart = addDays(startOfWeek(endDate), -7 * (weeks - 1))
  const completedAt = scoped
    .map((t) => toLocalDate(t.completedAt))
    .filter((d): d is string => Boolean(d))
    .sort()

  return Array.from({ length: weeks }, (_, index) => {
    const weekStart = addDays(windowStart, index * 7)
    const weekEnd = addDays(weekStart, 6)
    const completed = completedAt.filter((d) => d >= weekStart && d <= weekEnd).length
    // 累计 = 截至本周结束的全部完成量（窗口之前的完成量自然计入，形成起始基数）
    const cumulative = completedAt.filter((d) => d <= weekEnd).length
    return {
      weekStart,
      label: weekStart.slice(5),
      completed,
      cumulative,
      rate: percent(cumulative, total),
    }
  })
}
