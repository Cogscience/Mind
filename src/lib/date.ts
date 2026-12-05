/**
 * 轻量日期工具：全部基于本地时区，把「YYYY-MM-DD」当作本地日期字符串处理，
 * 不使用 Date 的 UTC 解析，避免出现跨时区偏移导致日历错一天。
 */

import type { SlotId } from '../types'

export const WEEKDAY_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
export const WEEKDAY_SHORT_CN = ['一', '二', '三', '四', '五', '六', '日']
export const SLOT_ORDER: SlotId[] = ['allday', 'morning', 'afternoon', 'evening']
export const SLOT_LABEL: Record<SlotId, string> = {
  allday: '全天',
  morning: '上午',
  afternoon: '下午',
  evening: '晚上',
}
export const SLOT_TIME_HINT: Record<SlotId, string> = {
  allday: '不限时段',
  morning: '08:00 - 12:00',
  afternoon: '13:00 - 18:00',
  evening: '19:00 - 23:00',
}

const pad = (n: number) => String(n).padStart(2, '0')

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function fromISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1)
}

export function todayISO(): string {
  return toISODate(new Date())
}

export function nowISO(): string {
  return new Date().toISOString()
}

/**
 * 把 ISO 时间戳（UTC）转成本地时区的 YYYY-MM-DD。
 * 直接 slice(0,10) 会按 UTC 取日期，东八区凌晨完成的记录会被算到前一天，
 * 所以凡是「从时间戳推日期」的地方都要走这个函数。
 */
export function toLocalDate(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value.slice(0, 10)
  return toISODate(date)
}

export function addDays(iso: string, days: number): string {
  const d = fromISODate(iso)
  d.setDate(d.getDate() + days)
  return toISODate(d)
}

export function addMonths(iso: string, months: number): string {
  const d = fromISODate(iso)
  const day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + months)
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(day, lastDay))
  return toISODate(d)
}

export function diffDays(a: string, b: string): number {
  const ms = fromISODate(a).getTime() - fromISODate(b).getTime()
  return Math.round(ms / 86400000)
}

/** 周一开始的一周 */
export function startOfWeek(iso: string): string {
  const d = fromISODate(iso)
  const dow = d.getDay() // 0=Sun
  const back = dow === 0 ? 6 : dow - 1
  d.setDate(d.getDate() - back)
  return toISODate(d)
}

export function endOfWeek(iso: string): string {
  return addDays(startOfWeek(iso), 6)
}

export function weekDays(iso: string): string[] {
  const start = startOfWeek(iso)
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export function startOfMonth(iso: string): string {
  const d = fromISODate(iso)
  return toISODate(new Date(d.getFullYear(), d.getMonth(), 1))
}

export function endOfMonth(iso: string): string {
  const d = fromISODate(iso)
  return toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0))
}

/** 月视图矩阵：固定 6 行 × 7 列，周一开始 */
export function monthMatrix(iso: string): string[][] {
  const first = startOfMonth(iso)
  const gridStart = startOfWeek(first)
  const rows: string[][] = []
  for (let r = 0; r < 6; r += 1) {
    const row: string[] = []
    for (let c = 0; c < 7; c += 1) {
      row.push(addDays(gridStart, r * 7 + c))
    }
    rows.push(row)
  }
  return rows
}

export function isSameMonth(a: string, b: string): boolean {
  return a.slice(0, 7) === b.slice(0, 7)
}

export function isToday(iso: string): boolean {
  return iso === todayISO()
}

export function isWeekend(iso: string): boolean {
  const dow = fromISODate(iso).getDay()
  return dow === 0 || dow === 6
}

export function formatDateCN(iso: string): string {
  const d = fromISODate(iso)
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日${WEEKDAY_CN[d.getDay()]}`
}

export function formatDateShort(iso: string): string {
  const d = fromISODate(iso)
  return `${d.getMonth() + 1}月${d.getDate()}日`
}

export function formatMonthTitle(iso: string): string {
  const d = fromISODate(iso)
  return `${d.getFullYear()}年 ${d.getMonth() + 1}月`
}

export function formatClock(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function formatTimeFromISO(value: string | null | undefined): string {
  if (!value) return '--:--'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '--:--'
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function relativeDayLabel(iso: string): string {
  const delta = diffDays(iso, todayISO())
  if (delta === 0) return '今天'
  if (delta === 1) return '明天'
  if (delta === -1) return '昨天'
  if (delta > 1 && delta <= 7) return `${delta} 天后`
  if (delta < -1 && delta >= -7) return `${Math.abs(delta)} 天前`
  return formatDateShort(iso)
}

export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  const rest = m % 60
  return rest === 0 ? `${h}h` : `${h}h ${rest}m`
}

export function formatSeconds(total: number): string {
  const s = Math.max(0, Math.floor(total))
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`
}

/** ISO 周编号，例如 2026-W18 */
export function isoWeekLabel(iso: string): string {
  const d = fromISODate(iso)
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const dayNr = (target.getDay() + 6) % 7
  target.setDate(target.getDate() - dayNr + 3)
  const firstThursday = new Date(target.getFullYear(), 0, 4)
  const firstDayNr = (firstThursday.getDay() + 6) % 7
  firstThursday.setDate(firstThursday.getDate() - firstDayNr + 3)
  const week = 1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * 86400000))
  return `${target.getFullYear()}-W${pad(week)}`
}

export function monthKey(iso: string): string {
  return iso.slice(0, 7)
}

export function monthLabel(iso: string): string {
  const [y, m] = iso.split('-')
  return `${y.slice(2)}年${Number(m)}月`
}

export function greetingByHour(hour: number): string {
  if (hour < 5) return '夜深了'
  if (hour < 11) return '早上好'
  if (hour < 13) return '中午好'
  if (hour < 18) return '下午好'
  if (hour < 23) return '晚上好'
  return '夜深了'
}
