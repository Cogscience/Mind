import type { WorkspaceData } from '../types'
import { nowISO } from '../lib/date'
import { PRESET_RESOURCE_CATEGORIES } from './seed'

/** 首次打开时的干净空白初始数据（不包含任何示例项目、任务、提醒、笔记或预置资源） */
export function createInitialData(): WorkspaceData {
  const now = nowISO()

  return {
    settings: {
      userName: '',
      theme: 'dark',
      accent: 'violet',
      pomodoroFocusMinutes: 25,
      pomodoroBreakMinutes: 5,
      dailyTaskGoal: 6,
      dailyFocusGoalMinutes: 150,
      checkInReminderEnabled: true,
      checkInReminderTime: '09:00',
      researchDirections: [],
      resourceCategories: [...PRESET_RESOURCE_CATEGORIES],
      updatedAt: now,
    },
    projects: [],
    projectStages: [],
    tasks: [],
    sessions: {},
    checkIns: {},
    plans: [],
    learningItems: [],
    resources: [],
    pomodoroSessions: [],
    pomodoro: {
      mode: 'focus',
      status: 'idle',
      remainingSeconds: 25 * 60,
      roundsCompleted: 0,
      taskId: null,
      category: '专注',
      startedAt: null,
      lastTickAt: null,
    },
    taskFocusSessions: [],
    taskFocusTimer: {
      status: 'idle',
      taskId: null,
      date: null,
      startedAt: null,
    },
    reminders: [],
    notebooks: [],
    planGoals: [],
    weeklySummaries: {},
    monthlyProjectNotes: {},
    notes: [],
  }
}
