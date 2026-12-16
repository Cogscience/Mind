import { useEffect, useRef } from 'react'
import { isAutoPushSuppressed, isCloudSyncConfigured, pullFromCloud, pushToCloud, useCloudSyncStore } from '../lib/cloudSync'
import { useWorkspaceStore } from '../store/workspace'

/**
 * 自动云端同步钩子：仅在主界面（AppLayout）挂载。
 * - 启动且本地 IndexedDB 笔记正文加载完成后，自动检查并拉取云端较新数据；
 * - 本地数据发生变更时，防抖 2.5 秒后自动推送到 Supabase；
 * - 切回前台 / 网络恢复 / 每 60 秒自动检查拉取另一端（手机或电脑）的更新。
 */
export function useCloudSync() {
  const config = useCloudSyncStore((s) => s.config)
  const hydrated = useWorkspaceStore((s) => s.hydrated)
  const noteBodiesHydrated = useWorkspaceStore((s) => s.noteBodiesHydrated)
  const pushTimer = useRef<number | null>(null)
  const initialPulled = useRef(false)

  const enabled = config.autoSync && isCloudSyncConfigured(config)

  // 1. 启动后首次拉取云端更新
  useEffect(() => {
    if (!enabled || !hydrated || !noteBodiesHydrated) return
    if (initialPulled.current) return
    initialPulled.current = true
    void pullFromCloud(false)
  }, [enabled, hydrated, noteBodiesHydrated])

  // 2. 监听本地状态变化，防抖推送到云端
  useEffect(() => {
    if (!enabled || !hydrated || !noteBodiesHydrated) return

    const unsubscribe = useWorkspaceStore.subscribe((state, prev) => {
      if (isAutoPushSuppressed()) return
      // 忽略纯水合标志或番茄钟每秒 tick 带来的高频变化
      const dataChanged =
        state.settings !== prev.settings ||
        state.projects !== prev.projects ||
        state.projectStages !== prev.projectStages ||
        state.tasks !== prev.tasks ||
        state.sessions !== prev.sessions ||
        state.checkIns !== prev.checkIns ||
        state.plans !== prev.plans ||
        state.learningItems !== prev.learningItems ||
        state.resources !== prev.resources ||
        state.pomodoroSessions !== prev.pomodoroSessions ||
        state.taskFocusSessions !== prev.taskFocusSessions ||
        state.taskFocusTimer !== prev.taskFocusTimer ||
        state.reminders !== prev.reminders ||
        state.notebooks !== prev.notebooks ||
        state.notes !== prev.notes ||
        state.planGoals !== prev.planGoals ||
        state.weeklySummaries !== prev.weeklySummaries ||
        state.monthlyProjectNotes !== prev.monthlyProjectNotes

      if (!dataChanged) return

      if (pushTimer.current) window.clearTimeout(pushTimer.current)
      pushTimer.current = window.setTimeout(() => {
        pushTimer.current = null
        if (!isAutoPushSuppressed()) {
          void pushToCloud()
        }
      }, 2500)
    })

    return () => {
      unsubscribe()
      if (pushTimer.current) {
        window.clearTimeout(pushTimer.current)
        pushTimer.current = null
      }
    }
  }, [enabled, hydrated, noteBodiesHydrated])

  // 3. 切回前台 / 恢复联网 / 定时检查云端更新
  useEffect(() => {
    if (!enabled || !hydrated || !noteBodiesHydrated) return

    const checkPull = () => {
      if (document.visibilityState === 'visible' && !pushTimer.current) {
        void pullFromCloud(false)
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkPull()
    }

    window.addEventListener('online', checkPull)
    document.addEventListener('visibilitychange', onVisibility)
    const interval = window.setInterval(checkPull, 60_000)

    return () => {
      window.removeEventListener('online', checkPull)
      document.removeEventListener('visibilitychange', onVisibility)
      window.clearInterval(interval)
    }
  }, [enabled, hydrated, noteBodiesHydrated])
}
