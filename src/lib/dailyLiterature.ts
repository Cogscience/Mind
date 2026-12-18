import type { Task } from '../types'
import { nowISO } from './date'

export const DAILY_LIT_PREFIX = 'daily-lit::'

/** 每日文献阅读专属红色 */
export const DAILY_LIT_COLOR = '#e11d48'

export function dailyLiteratureId(date: string): string {
  return `${DAILY_LIT_PREFIX}${date}`
}

export function isDailyLiteratureTask(taskOrId: Pick<Task, 'id'> | string | null | undefined): boolean {
  if (!taskOrId) return false
  const id = typeof taskOrId === 'string' ? taskOrId : taskOrId.id
  return id.startsWith(DAILY_LIT_PREFIX)
}

export function dailyLiteratureDateFromId(id: string): string | null {
  if (!id.startsWith(DAILY_LIT_PREFIX)) return null
  const date = id.slice(DAILY_LIT_PREFIX.length)
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null
}

export function createDailyLiteratureTask(date: string): Task {
  const ts = nowISO()
  return {
    id: dailyLiteratureId(date),
    title: '文献阅读',
    description: '每日基本功：文献阅读（不参与项目统计）',
    projectId: null,
    stageId: null,
    priority: 'high',
    status: 'todo',
    dueDate: null,
    scheduledDate: date,
    slot: 'allday',
    startTime: null,
    endTime: null,
    estimatedMinutes: 0,
    actualMinutes: 0,
    subtasks: [],
    linkedRefs: [],
    resourceIds: [],
    learningItemId: null,
    repeat: null,
    order: -1,
    completedAt: null,
    createdAt: ts,
    updatedAt: ts,
  }
}

/** 返回某一天包含内置「文献阅读」的任务列表（固定位于全天栏首位；若当天已手动删除则不再显示） */
export function tasksForDateWithDailyLit(tasks: Task[], date: string): Task[] {
  const id = dailyLiteratureId(date)
  const dayTasks = tasks.filter((t) => t.scheduledDate === date)
  const existing = dayTasks.find((t) => t.id === id)
  if (existing) {
    if (existing.status === 'skipped') {
      return dayTasks.filter((t) => t.id !== id)
    }
    return dayTasks
  }
  return [createDailyLiteratureTask(date), ...dayTasks]
}
