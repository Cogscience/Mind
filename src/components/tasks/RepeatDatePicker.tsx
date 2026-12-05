import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  WEEKDAY_SHORT_CN,
  addDays,
  formatMonthTitle,
  fromISODate,
  isSameMonth,
  isToday,
  monthMatrix,
  toISODate,
} from '../../lib/date'
import { cn } from '../../lib/utils'
import { Button, IconButton } from '../ui'

const monthKeyOf = (iso: string) => `${iso.slice(0, 7)}-01`
const shiftMonth = (monthIso: string, delta: number) => {
  const date = fromISODate(monthIso)
  return toISODate(new Date(date.getFullYear(), date.getMonth() + delta, 1))
}

/** 在开始～结束日期之间点选具体日期（窗口外灰色不可点），可多选 */
export function RepeatDatePicker({
  startDate,
  endDate,
  selected,
  onChange,
}: {
  startDate: string
  endDate: string
  selected: string[]
  onChange: (dates: string[]) => void
}) {
  const windowStart = startDate || ''
  const windowEnd = endDate && endDate >= windowStart ? endDate : windowStart
  const [month, setMonth] = useState(() => monthKeyOf(windowStart || toISODate(new Date())))

  useEffect(() => {
    if (windowStart) setMonth(monthKeyOf(windowStart))
  }, [windowStart])

  const matrix = useMemo(() => monthMatrix(month), [month])
  const chosen = useMemo(() => new Set(selected), [selected])
  const inWindow = (date: string) => Boolean(windowStart) && date >= windowStart && date <= windowEnd

  const toggle = (date: string) => {
    if (!inWindow(date)) return
    const next = chosen.has(date) ? selected.filter((item) => item !== date) : [...selected, date]
    onChange([...next].sort())
  }

  const windowDays = useMemo(() => {
    if (!windowStart) return []
    const days: string[] = []
    let cursor = windowStart
    let guard = 0
    while (cursor <= windowEnd && guard < 3700) {
      days.push(cursor)
      cursor = addDays(cursor, 1)
      guard += 1
    }
    return days
  }, [windowStart, windowEnd])

  return (
    <div className="rounded-xl border border-navy-100 p-3 dark:border-ink-800">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[12.5px] font-semibold text-navy-800 dark:text-ink-100">
            重复日期（已选 {selected.length} 天）
          </p>
          <p className="mt-0.5 text-[11px] text-navy-400">
            {windowStart ? `只能选 ${windowStart} ～ ${windowEnd} 之间的日期，其余日期灰色不可点` : '请先填写开始日期'}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button size="xs" onClick={() => onChange(windowDays)} disabled={windowDays.length === 0}>
            全选区间
          </Button>
          <Button size="xs" variant="ghost" onClick={() => onChange([])} disabled={selected.length === 0}>
            清空
          </Button>
        </div>
      </div>

      <div className="mb-2 flex items-center justify-between">
        <IconButton title="上个月" onClick={() => setMonth((current) => shiftMonth(current, -1))}>
          <ChevronLeft size={15} />
        </IconButton>
        <span className="text-[12.5px] font-semibold text-navy-700 dark:text-ink-200">{formatMonthTitle(month)}</span>
        <IconButton title="下个月" onClick={() => setMonth((current) => shiftMonth(current, 1))}>
          <ChevronRight size={15} />
        </IconButton>
      </div>

      <div className="grid grid-cols-7 gap-1">
        {WEEKDAY_SHORT_CN.map((label) => (
          <span key={label} className="py-1 text-center text-[10.5px] text-navy-400">
            {label}
          </span>
        ))}
        {matrix.flat().map((date) => {
          const selectable = inWindow(date)
          const active = chosen.has(date)
          const thisMonth = isSameMonth(date, month)
          return (
            <button
              key={date}
              type="button"
              disabled={!selectable}
              onClick={() => toggle(date)}
              className={cn(
                'flex h-8 items-center justify-center rounded-lg text-[12px] transition-colors',
                active && 'bg-navy-800 font-semibold text-white dark:bg-ink-600',
                !active && selectable && 'text-navy-700 hover:bg-accent-50 dark:text-ink-100 dark:hover:bg-ink-800',
                !selectable && 'cursor-not-allowed text-navy-200 dark:text-ink-700',
                !thisMonth && 'opacity-60',
                isToday(date) && !active && 'ring-1 ring-inset ring-accent-400',
              )}
              title={selectable ? date : `${date}（不在开始～结束区间内）`}
            >
              {Number(date.slice(8, 10))}
            </button>
          )
        })}
      </div>
    </div>
  )
}

