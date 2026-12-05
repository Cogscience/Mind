import { useEffect } from 'react'
import type { Reminder } from '../types'
import { fromISODate, nowISO } from '../lib/date'
import { sendSystemNotification } from '../lib/desktopBridge'
import { useWorkspaceStore } from '../store/workspace'
import { toast } from '../store/ui'

export function formatIntervalCN(minutes: number): string {
  const safe = Math.max(1, Math.round(minutes))
  if (safe < 60) return `${safe} 分钟`
  const hours = Math.floor(safe / 60)
  const mins = safe % 60
  return mins === 0 ? `${hours} 小时` : `${hours} 小时 ${mins} 分钟`
}

export function parseScheduledTargetMs(dateIso: string, time: string | null): number | null {
  if (!dateIso) return null
  const date = fromISODate(dateIso)
  if (Number.isNaN(date.getTime())) return null
  const [h, m] = (time || '09:00').split(':').map(Number)
  date.setHours(Number.isFinite(h) ? h : 9, Number.isFinite(m) ? m : 0, 0, 0)
  return date.getTime()
}

/**
 * 计算循环通知的下一次触发时间戳（毫秒）。
 * 以「首次通知日期 + 时间」为锚点，后续严格按 intervalMinutes 递推，避免时间漂移。
 */
export function getNextIntervalTriggerMs(reminder: Reminder, nowMs = Date.now()): number | null {
  const intervalMinutes = reminder.intervalMinutes ?? 0
  if (intervalMinutes <= 0) return null
  const stepMs = intervalMinutes * 60_000

  if (reminder.lastNotifiedAt) {
    const lastMs = new Date(reminder.lastNotifiedAt).getTime()
    if (!Number.isFinite(lastMs)) return null
    if (nowMs < lastMs + stepMs) return lastMs + stepMs
    const steps = Math.floor((nowMs - lastMs) / stepMs)
    return lastMs + steps * stepMs
  }

  const firstMs =
    (reminder.time ? parseScheduledTargetMs(reminder.date, reminder.time) : null) ??
    new Date(reminder.createdAt).getTime() + stepMs
  if (!Number.isFinite(firstMs)) return null

  if (nowMs <= firstMs) return firstMs
  const steps = Math.floor((nowMs - firstMs) / stepMs)
  const currentSlotMs = firstMs + steps * stepMs
  // 如果当前时间刚过某个整点槽位（15 分钟内），视为该槽位应立即触发；否则跳到下一个槽位
  if (nowMs - currentSlotMs <= 15 * 60_000) return currentSlotMs
  return currentSlotMs + stepMs
}

/**
 * 系统提醒通知调度器：仅挂载在主窗口（AppLayout）中，避免与桌面小组件重复触发。
 * 支持两种模式：
 * 1. scheduled（定时通知）：到达指定日期和时间后发送电脑通知；
 * 2. interval（循环通知）：到达「首次通知时间」触发第一次，之后每隔 intervalMinutes 分钟循环发送。
 */
export function useReminderNotifications() {
  useEffect(() => {
    const check = () => {
      const state = useWorkspaceStore.getState()
      const nowMs = Date.now()
      const nowStr = nowISO()

      for (const reminder of state.reminders) {
        if (reminder.done) continue
        const mode = reminder.mode ?? 'scheduled'

        if (mode === 'interval') {
          if (reminder.enabled === false) continue
          const intervalMinutes = reminder.intervalMinutes ?? 0
          if (intervalMinutes <= 0) continue

          const nextMs = getNextIntervalTriggerMs(reminder, nowMs)
          if (nextMs === null || nowMs < nextMs) continue

          // 将 lastNotifiedAt 对齐到本次触发槽位，保证下次严格按间隔准点触发
          state.markReminderNotified(reminder.id, new Date(nextMs).toISOString())
          const body = reminder.note.trim() || `循环提醒 · 每 ${formatIntervalCN(intervalMinutes)}`
          sendSystemNotification(`Mind 提醒：${reminder.title}`, body)
          toast(`提醒：${reminder.title}`, 'info')
        } else {
          if (reminder.lastNotifiedAt) continue
          const targetMs = parseScheduledTargetMs(reminder.date, reminder.time)
          if (targetMs === null) continue

          const elapsed = nowMs - targetMs
          // 到达设定时间且在 1 小时窗口内触发（避免多天前的旧数据一启动就刷屏）
          if (elapsed >= 0 && elapsed <= 60 * 60_000) {
            state.markReminderNotified(reminder.id, nowStr)
            const timeDesc = reminder.time ? `${reminder.date} ${reminder.time}` : reminder.date
            const body = reminder.note.trim() || `定时提醒 · ${timeDesc}`
            sendSystemNotification(`Mind 提醒：${reminder.title}`, body)
            toast(`提醒：${reminder.title}`, 'info')
          }
        }
      }
    }

    check()
    const timer = window.setInterval(check, 10_000)
    return () => window.clearInterval(timer)
  }, [])
}
