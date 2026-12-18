import type { ActiveTaskTimer, Project, Task, TaskFocusSession, TaskFocusTimer } from '../types'
import { DAILY_LIT_COLOR, isDailyLiteratureTask } from './dailyLiterature'
import { resolveProjectColor } from './utils'

export interface FocusTaskSummary {
  taskId: string
  taskTitle: string
  projectId: string | null
  seconds: number
  color: string
}

export function focusColorForTask(
  task: Pick<Task, 'id' | 'projectId' | 'createdAt'>,
  _tasks: Task[],
  projects: Project[],
): string {
  if (isDailyLiteratureTask(task)) return DAILY_LIT_COLOR
  if (!task.projectId) return resolveProjectColor('slate').hex
  const project = projects.find((item) => item.id === task.projectId)
  return resolveProjectColor(project?.color ?? 'slate').hex
}

export function getActiveTaskTimers(timer: TaskFocusTimer): ActiveTaskTimer[] {
  const map = timer.activeTimers
  if (map && Object.keys(map).length > 0) {
    return Object.values(map).filter((entry): entry is ActiveTaskTimer => Boolean(entry && entry.taskId && entry.startedAt))
  }
  if (timer.status === 'running' && timer.taskId && timer.startedAt) {
    return [{ taskId: timer.taskId, date: timer.date ?? '', startedAt: timer.startedAt }]
  }
  return []
}

export function isTaskFocusing(timer: TaskFocusTimer, taskId: string): boolean {
  return getActiveTaskTimers(timer).some((entry) => entry.taskId === taskId)
}

export function runningFocusSecondsForTask(timer: TaskFocusTimer, taskId: string, nowMs: number): number {
  const entry = getActiveTaskTimers(timer).find((item) => item.taskId === taskId)
  if (!entry) return 0
  const started = new Date(entry.startedAt).getTime()
  if (!Number.isFinite(started)) return 0
  return Math.max(0, Math.floor((nowMs - started) / 1000))
}

export function runningFocusSecondsForDate(timer: TaskFocusTimer, date: string, nowMs: number): number {
  return getActiveTaskTimers(timer)
    .filter((entry) => entry.date === date)
    .reduce((sum, entry) => {
      const started = new Date(entry.startedAt).getTime()
      if (!Number.isFinite(started)) return sum
      return sum + Math.max(0, Math.floor((nowMs - started) / 1000))
    }, 0)
}

export function runningFocusSeconds(timer: TaskFocusTimer, nowMs: number): number {
  if (timer.status !== 'running' || !timer.startedAt) return 0
  const started = new Date(timer.startedAt).getTime()
  if (!Number.isFinite(started)) return 0
  return Math.max(0, Math.floor((nowMs - started) / 1000))
}

export function buildFocusSummaries(
  tasks: Task[],
  sessions: TaskFocusSession[],
  timer: TaskFocusTimer,
  projects: Project[],
  date: string,
  nowMs: number,
): FocusTaskSummary[] {
  const totals = new Map<string, FocusTaskSummary>()
  for (const session of sessions) {
    if (session.date !== date) continue
    const current = totals.get(session.taskId)
    totals.set(session.taskId, {
      taskId: session.taskId,
      taskTitle: session.taskTitle,
      projectId: session.projectId,
      seconds: (current?.seconds ?? 0) + session.durationSeconds,
      color: current?.color ?? resolveProjectColor('slate').hex,
    })
  }

  for (const active of getActiveTaskTimers(timer)) {
    if (active.date !== date) continue
    const task = tasks.find((item) => item.id === active.taskId)
    const started = new Date(active.startedAt).getTime()
    const elapsed = Number.isFinite(started) ? Math.max(0, Math.floor((nowMs - started) / 1000)) : 0
    if (task && elapsed > 0) {
      const current = totals.get(task.id)
      totals.set(task.id, {
        taskId: task.id,
        taskTitle: task.title,
        projectId: task.projectId,
        seconds: (current?.seconds ?? 0) + elapsed,
        color: current?.color ?? resolveProjectColor('slate').hex,
      })
    }
  }

  return [...totals.values()]
    .flatMap((summary) => {
      const task = tasks.find((item) => item.id === summary.taskId)
      if (!task) return []
      return [
        {
          ...summary,
          taskTitle: task.title,
          projectId: task.projectId,
          color: focusColorForTask(task, tasks, projects),
        },
      ]
    })
    .sort((a, b) => b.seconds - a.seconds)
}

export function formatFocusDuration(seconds: number): string {
  const value = Math.max(0, Math.floor(seconds))
  if (value < 60) return `${value}秒`
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  if (hours === 0) return `${minutes}分钟`
  return minutes === 0 ? `${hours}小时` : `${hours}小时 ${minutes}分钟`
}
