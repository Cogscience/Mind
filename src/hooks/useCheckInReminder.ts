import { useEffect, useRef } from 'react'
import { useWorkspaceStore } from '../store/workspace'
import { todayISO } from '../lib/date'
import { toast } from '../store/ui'

const REMINDED_KEY = 'mind:reminded-on'

/**
 * 打卡提醒：到设定时间后弹出站内提示（每天一次）。
 * 未做系统通知授权，避免打扰；后续可接 Notification API。
 */
export function useCheckInReminder() {
  const enabled = useWorkspaceStore((s) => s.settings.checkInReminderEnabled)
  const reminderTime = useWorkspaceStore((s) => s.settings.checkInReminderTime)
  const lastFired = useRef(false)

  useEffect(() => {
    if (!enabled) return
    const check = () => {
      const [h, m] = reminderTime.split(':').map(Number)
      if (Number.isNaN(h) || Number.isNaN(m)) return
      const now = new Date()
      const due = now.getHours() > h || (now.getHours() === h && now.getMinutes() >= m)
      if (!due || lastFired.current) return
      if (localStorage.getItem(REMINDED_KEY) === todayISO()) return
      lastFired.current = true
      localStorage.setItem(REMINDED_KEY, todayISO())
      toast('今天的任务还没勾完，去「今日任务」看看', 'info')
    }
    check()
    const timer = window.setInterval(check, 60_000)
    return () => window.clearInterval(timer)
  }, [enabled, reminderTime])
}
