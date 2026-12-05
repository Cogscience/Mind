import type { RepeatRule, Task } from '../types'
import { addDays, fromISODate } from './date'

/** 重复任务一次性铺到日历时的最多实例数（防止每天重复 + 超长区间生成上千条） */
export const MAX_OCCURRENCES = 120

/**
 * 列出重复规则在 [startDate, endDate] 内会落在哪些日子。
 * - 指定日期：直接用选中的日期（并补上开始日期本身）
 * - 每天 / 每周 / 自定义间隔：从开始日期按规则递进，直到结束日期（没填结束日期时默认往后 30 天）
 */
export function occurrenceDates(rule: RepeatRule | null, startDate: string, endDate: string | null): string[] {
  if (!rule || rule.frequency === 'none' || !startDate) return [startDate].filter(Boolean)
  const lastDay = endDate && endDate >= startDate ? endDate : addDays(startDate, 30)
  const dates = new Set<string>([startDate])

  if (rule.frequency === 'dates') {
    ;(rule.dates ?? []).forEach((date) => {
      if (date >= startDate && date <= lastDay) dates.add(date)
    })
    return [...dates].sort().slice(0, MAX_OCCURRENCES)
  }

  if (rule.frequency === 'daily') {
    let cursor = startDate
    while (cursor <= lastDay && dates.size < MAX_OCCURRENCES) {
      dates.add(cursor)
      cursor = addDays(cursor, 1)
    }
    return [...dates].sort()
  }

  if (rule.frequency === 'custom') {
    const step = Math.max(1, rule.intervalDays ?? 1)
    let cursor = startDate
    while (cursor <= lastDay && dates.size < MAX_OCCURRENCES) {
      dates.add(cursor)
      cursor = addDays(cursor, step)
    }
    return [...dates].sort()
  }

  // 每周
  const weekdays = [...(rule.daysOfWeek ?? [])].sort((a, b) => a - b)
  if (weekdays.length === 0) {
    let cursor = startDate
    while (cursor <= lastDay && dates.size < MAX_OCCURRENCES) {
      dates.add(cursor)
      cursor = addDays(cursor, 7)
    }
    return [...dates].sort()
  }
  let cursor = startDate
  while (cursor <= lastDay && dates.size < MAX_OCCURRENCES) {
    if (weekdays.includes(fromISODate(cursor).getDay())) dates.add(cursor)
    cursor = addDays(cursor, 1)
  }
  return [...dates].sort()
}

/** 计算重复任务的下一次日期；返回 null 表示不再重复 */
export function nextOccurrence(rule: RepeatRule | null, fromDate: string): string | null {
  if (!rule || rule.frequency === 'none') return null

  let next: string | null = null
  if (rule.frequency === 'daily') {
    next = addDays(fromDate, 1)
  } else if (rule.frequency === 'dates') {
    const dates = [...(rule.dates ?? [])].sort()
    next = dates.find((date) => date > fromDate) ?? null
  } else if (rule.frequency === 'custom') {
    const step = Math.max(1, rule.intervalDays ?? 1)
    next = addDays(fromDate, step)
  } else if (rule.frequency === 'weekly') {
    const weekdays = [...(rule.daysOfWeek ?? [])].sort((a, b) => a - b)
    if (weekdays.length === 0) {
      next = addDays(fromDate, 7)
    } else {
      for (let i = 1; i <= 7; i += 1) {
        const candidate = addDays(fromDate, i)
        if (weekdays.includes(fromISODate(candidate).getDay())) {
          next = candidate
          break
        }
      }
    }
  }

  if (!next) return null
  if (rule.until && next > rule.until) return null
  return next
}

/** 重复规则的文字说明 */
export function describeRepeat(task: Task): string | null {
  const rule = task.repeat
  if (!rule || rule.frequency === 'none') return null
  if (rule.frequency === 'daily') return '每天重复'
  if (rule.frequency === 'dates') return `指定 ${rule.dates?.length ?? 0} 个日期`
  if (rule.frequency === 'custom') return `每 ${rule.intervalDays ?? 1} 天重复`
  const names = ['日', '一', '二', '三', '四', '五', '六']
  const days = (rule.daysOfWeek ?? []).map((d) => names[d]).join('、')
  return days ? `每周 ${days}` : '每周重复'
}
