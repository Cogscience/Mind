import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import {
  createDailyLiteratureTask,
  dailyLiteratureDateFromId,
  isDailyLiteratureTask,
} from '../lib/dailyLiterature'
import type {
  AcademicResource,
  CheckInType,
  DailyCheckIn,
  LearningItem,
  LearningPlan,
  Note,
  PlanGoal,
  PlanScope,
  LearningStatus,
  PomodoroRuntime,
  PomodoroSession,
  Project,
  ProjectStage,
  Reminder,
  ReminderDraft,
  SessionStatus,
  SlotId,
  Subtask,
  Task,
  TaskDraft,
  TaskFocusSession,
  TaskFocusTimer,
  TaskSession,
  TaskStatus,
  UserSettings,
  WorkspaceData,
} from '../types'
import { persistenceAdapter, STORAGE_KEY } from '../data/adapter'
import { createInitialData } from '../data/initial'
import { PRESET_RESOURCE_CATEGORIES, buildPlanFromDirections } from '../data/seed'
import {
  clearNoteBodies,
  deleteNoteBodies,
  loadAllNoteBodies,
  saveNoteBody,
} from '../data/noteBodies'
import {
  deleteCanvasFileFromDisk,
  deleteCanvasFolderOnDisk,
  renameCanvasFolderOnDisk,
  syncAllCanvasesToDisk,
  syncCanvasFileToDisk,
} from '../lib/canvasFileSync'
import { addDays, nowISO, SLOT_LABEL, toLocalDate, todayISO } from '../lib/date'
import { getActiveTaskTimers, isTaskFocusing } from '../lib/focus'
import { occurrenceDates } from '../lib/repeat'
import { mergeResourceCategories, migrateReminderType, uid } from '../lib/utils'
import { toast } from './ui'

const clone = <T,>(value: T): T =>
  typeof structuredClone === 'function' ? structuredClone(value) : (JSON.parse(JSON.stringify(value)) as T)

export interface UndoEntry {
  id: string
  label: string
  at: string
  data: WorkspaceData
}

type Persisted = WorkspaceData

function snapshot(state: WorkspaceState, includeNoteBodies = false): Persisted {
  return clone({
    settings: state.settings,
    projects: state.projects,
    projectStages: state.projectStages,
    tasks: state.tasks,
    sessions: state.sessions,
    checkIns: state.checkIns,
    plans: state.plans,
    learningItems: state.learningItems,
    resources: state.resources,
    pomodoroSessions: state.pomodoroSessions,
    pomodoro: state.pomodoro,
    taskFocusSessions: state.taskFocusSessions,
    taskFocusTimer: state.taskFocusTimer,
    reminders: state.reminders,
    notebooks: state.notebooks,
    notes: state.notes.map((note) => ({ ...note, contentHtml: includeNoteBodies ? note.contentHtml : '' })),
    planGoals: state.planGoals,
    weeklySummaries: state.weeklySummaries,
    monthlyProjectNotes: state.monthlyProjectNotes,
  })
}

/** 所有会改动业务数据的操作都经过这里：自动压入撤销栈 */
function mutate(state: WorkspaceState, label: string, patch: Partial<Persisted>): Partial<WorkspaceState> {
  const entry: UndoEntry = { id: uid('undo'), label, at: nowISO(), data: snapshot(state) }
  return {
    ...patch,
    undoStack: [entry, ...state.undoStack].slice(0, 30),
    lastActionLabel: label,
  }
}

function emptyCheckIn(date: string): DailyCheckIn {
  return {
    date,
    attendance: [],
    focusMinutes: 0,
    completedTaskIds: [],
    note: '',
    updatedAt: nowISO(),
  }
}

function sessionKey(date: string, slot: SlotId): string {
  return `${date}::${slot}`
}

function emptySession(date: string, slot: SlotId): TaskSession {
  return {
    id: sessionKey(date, slot),
    date,
    slot,
    status: 'idle',
    checkedInAt: null,
    note: '',
    updatedAt: nowISO(),
  }
}

export interface WorkspaceState extends WorkspaceData {
  hydrated: boolean
  noteBodiesHydrated: boolean
  lastActionLabel: string | null
  undoStack: UndoEntry[]

  // 设置
  updateSettings: (patch: Partial<UserSettings>) => void
  toggleTheme: () => void

  // 项目与子项目
  upsertProject: (input: Partial<Project> & { name: string }) => string
  deleteProject: (id: string) => void
  moveProject: (sourceId: string, targetId: string, placement: 'before' | 'after') => void
  moveProjectStage: (sourceId: string, targetId: string, placement: 'before' | 'after') => void
  createProjectStage: (input: {
    projectId: string
    title: string
    startDate: string
    endDate: string
    description?: string
  }) => string
  updateProjectStage: (
    id: string,
    patch: Partial<Pick<ProjectStage, 'title' | 'startDate' | 'endDate' | 'description' | 'order'>>,
  ) => void
  deleteProjectStage: (id: string) => void

  // 任务
  createTask: (draft: TaskDraft) => string
  updateTask: (id: string, patch: Partial<Task>) => void
  deleteTask: (id: string) => void
  pruneExpiredUnassignedTasks: () => number
  setTaskStatus: (id: string, status: TaskStatus) => void
  toggleTaskDone: (id: string) => void
  moveTask: (id: string, date: string | null, slot: SlotId) => void
  toggleSubtask: (taskId: string, subtaskId: string) => void
  addSubtask: (taskId: string, title: string) => void
  updateSubtask: (taskId: string, subtaskId: string, patch: Partial<Subtask>) => void
  removeSubtask: (taskId: string, subtaskId: string) => void

  // 时段与打卡
  setSessionStatus: (date: string, slot: SlotId, status: SessionStatus) => void
  setSessionNote: (date: string, slot: SlotId, note: string) => void
  quickCheckIn: (type: CheckInType, date?: string) => void
  removeAttendance: (date: string, entryId: string) => void
  setDayNote: (date: string, note: string) => void
  addFocusMinutes: (date: string, minutes: number) => void

  // 番茄钟
  setPomodoro: (patch: Partial<PomodoroRuntime>) => void
  startPomodoro: () => void
  pausePomodoro: () => void
  switchPomodoroMode: () => void
  clearPomodoro: () => void
  tickPomodoro: () => void
  finishPomodoroRound: (status?: PomodoroSession['status']) => void

  // 任务专注计时
  toggleTaskFocus: (taskId: string) => void
  deleteTaskFocus: (taskId: string) => void

  // 学习规划
  createPlanFromDirections: (direction: string) => void
  createPlan: (input: { title: string; direction: string; description?: string; targetDate?: string | null }) => string
  updatePlan: (id: string, patch: Partial<LearningPlan>) => void
  deletePlan: (id: string) => void
  createLearningItem: (
    planId: string,
    input: { title: string; stage?: LearningItem['stage']; description?: string; estimatedHours?: number; targetDate?: string | null; url?: string },
  ) => void
  updateLearningItem: (id: string, patch: Partial<LearningItem>) => void
  deleteLearningItem: (id: string) => void
  setLearningStatus: (id: string, status: LearningStatus) => void
  scheduleLearningItem: (id: string, date: string, slot: SlotId) => void

  // 网站资源
  createResource: (input: { name: string; url: string; category: string; note?: string }) => void
  updateResource: (id: string, patch: Partial<AcademicResource>) => void
  deleteResource: (id: string) => void
  toggleResourceFavorite: (id: string) => void
  moveResource: (sourceId: string, targetId: string, placement: 'before' | 'after') => void

  // 提醒
  createReminder: (draft: ReminderDraft) => void
  updateReminder: (id: string, patch: Partial<Reminder>) => void
  deleteReminder: (id: string) => void
  toggleReminderDone: (id: string) => void
  toggleReminderEnabled: (id: string) => void
  /** 系统通知触发后静默记录时间戳（不进撤销栈） */
  markReminderNotified: (id: string, at?: string) => void

  // 画布文件夹与画布
  createNotebook: (name?: string) => string
  renameNotebook: (id: string, name: string) => void
  deleteNotebook: (id: string) => void
  createNote: (notebookId: string, title?: string, initialContentHtml?: string) => string
  updateNote: (id: string, patch: Partial<Pick<Note, 'title' | 'notebookId' | 'lineHeight'>>) => void
  /** 正文输入（高频）：只写数据，不进撤销栈，避免每敲一个字就克隆一份快照 */
  setNoteContent: (id: string, contentHtml: string) => boolean
  deleteNote: (id: string) => void

  // 长期规划（学习规划页，不进入任务系统）
  addPlanGoal: (scope: PlanScope, period: string, text: string) => string
  updatePlanGoal: (id: string, patch: Partial<Pick<PlanGoal, 'text' | 'done'>>) => void
  deletePlanGoal: (id: string) => void
  togglePlanGoal: (id: string) => void

  // 周总结
  setWeeklySummary: (weekStart: string, content: string) => void
  setMonthlyProjectNote: (monthKey: string, content: string) => void

  // 数据设置
  importData: (data: WorkspaceData) => void
  applyCloudSnapshot: (data: WorkspaceData) => void
  resetAll: () => void
  clearAll: () => void
  undo: () => void
}

function buildTaskFocusTimerFromMap(
  activeMap: Record<string, { taskId: string; date: string; startedAt: string }>,
): TaskFocusTimer {
  const entries = Object.values(activeMap).filter((e) => e && e.taskId && e.startedAt)
  if (entries.length === 0) {
    return { status: 'idle', taskId: null, date: null, startedAt: null, activeTimers: {} }
  }
  const latest = entries[entries.length - 1]
  return {
    status: 'running',
    taskId: latest.taskId,
    date: latest.date,
    startedAt: latest.startedAt,
    activeTimers: activeMap,
  }
}

function removeTimerForTask(timer: TaskFocusTimer, taskId: string): TaskFocusTimer {
  const nextMap: Record<string, { taskId: string; date: string; startedAt: string }> = {}
  for (const entry of getActiveTaskTimers(timer)) {
    if (entry.taskId !== taskId) nextMap[entry.taskId] = entry
  }
  return buildTaskFocusTimerFromMap(nextMap)
}

function ensureCheckIn(checkIns: Record<string, DailyCheckIn>, date: string): DailyCheckIn {
  return checkIns[date] ?? emptyCheckIn(date)
}

/**
 * 把任意历史版本的持久化数据补齐成当前 schema。
 * 这是「新增字段导致老用户白屏」的根治手段：zustand 默认是浅合并，
 * 老数据里的 settings 会整体覆盖掉默认值，于是新增字段变成 undefined。
 */
function normalizePersisted(persisted: unknown): WorkspaceData {
  const base = createInitialData()
  const p = (persisted ?? {}) as Partial<WorkspaceData>

  const settings: UserSettings = { ...base.settings, ...(p.settings ?? {}) }
  settings.researchDirections = settings.researchDirections ?? base.settings.researchDirections
  settings.resourceCategories = settings.resourceCategories ?? [...PRESET_RESOURCE_CATEGORIES]
  settings.accent = settings.accent ?? base.settings.accent

  return {
    settings,
    projects: p.projects ?? [],
    projectStages: Array.isArray(p.projectStages) ? p.projectStages : [],
    tasks: p.tasks ?? [],
    sessions: p.sessions ?? {},
    checkIns: p.checkIns ?? {},
    plans: p.plans ?? [],
    learningItems: p.learningItems ?? [],
    // 只有在字段整体缺失时才回退到预置资源；用户主动删空的情况要尊重（空数组）
    resources: Array.isArray(p.resources) ? p.resources : base.resources,
    pomodoroSessions: p.pomodoroSessions ?? [],
    pomodoro: { ...base.pomodoro, ...(p.pomodoro ?? {}), status: 'idle', lastTickAt: null },
    taskFocusSessions: Array.isArray(p.taskFocusSessions) ? p.taskFocusSessions : [],
    taskFocusTimer: {
      ...base.taskFocusTimer,
      ...(p.taskFocusTimer ?? {}),
      status:
        p.taskFocusTimer?.status === 'running' && p.taskFocusTimer.taskId && p.taskFocusTimer.startedAt
          ? 'running'
          : 'idle',
    },
    // 提醒类型改版：旧的 submission / meeting / experiment / milestone / custom 统一映射到新分类
    reminders: (p.reminders ?? []).map((r) => ({ ...r, type: migrateReminderType(r.type as string | undefined) })),
    notebooks: p.notebooks ?? [],
    notes: (p.notes ?? []).map((note) => ({ ...note, lineHeight: note.lineHeight ?? 1.5 })),
    planGoals: p.planGoals ?? [],
    weeklySummaries:
      p.weeklySummaries && typeof p.weeklySummaries === 'object' && !Array.isArray(p.weeklySummaries)
        ? p.weeklySummaries
        : {},
    monthlyProjectNotes:
      p.monthlyProjectNotes && typeof p.monthlyProjectNotes === 'object' && !Array.isArray(p.monthlyProjectNotes)
        ? p.monthlyProjectNotes
        : {},
  }
}

const deletedNoteBodies = new Map<string, string>()
let noteHydrationPromise: Promise<void> | null = null

function rememberDeletedNoteBodies(notes: Note[]) {
  notes.forEach((note) => deletedNoteBodies.set(note.id, note.contentHtml))
}

function saveNoteBodiesFromNotes(notes: Note[]) {
  notes.forEach((note) => {
    if (!note.contentHtml) return
    void saveNoteBody(note.id, note.contentHtml).catch(() => {
      toast('画布内容保存失败，请先导出数据备份', 'danger')
    })
  })
}

async function hydrateNoteBodies(force = false) {
  if (noteHydrationPromise && !force) return noteHydrationPromise

  const run = (async () => {
    try {
      const stored = await loadAllNoteBodies()
      const state = useWorkspaceStore.getState()
      const missing: Note[] = []
      const notes = state.notes.map((note) => {
        if (Object.prototype.hasOwnProperty.call(stored, note.id)) {
          return { ...note, contentHtml: stored[note.id] }
        }
        if (note.contentHtml) missing.push(note)
        return note
      })
      if (missing.length > 0) {
        await Promise.all(missing.map((note) => saveNoteBody(note.id, note.contentHtml)))
      }
      useWorkspaceStore.setState({ notes, noteBodiesHydrated: true })
      syncAllCanvasesToDisk(state.notebooks, notes)
    } catch {
      useWorkspaceStore.setState({ noteBodiesHydrated: true })
      toast('IndexedDB 中的画布内容暂时无法读取，请先导出数据备份', 'danger')
    }
  })()

  noteHydrationPromise = run
  return run
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      ...createInitialData(),
      hydrated: false,
      noteBodiesHydrated: false,
      lastActionLabel: null,
      undoStack: [],

      /* ---------------- 设置 ---------------- */
      updateSettings: (patch) =>
        set((s) => mutate(s, '更新设置', { settings: { ...s.settings, ...patch, updatedAt: nowISO() } })),

      toggleTheme: () =>
        set((s) => {
          const theme = s.settings.theme === 'dark' ? 'light' : 'dark'
          document.documentElement.classList.toggle('dark', theme === 'dark')
          return { settings: { ...s.settings, theme, updatedAt: nowISO() } }
        }),

      /* ---------------- 项目 ---------------- */
      upsertProject: (input) => {
        const id = input.id ?? uid('proj')
        set((s) => {
          const exists = s.projects.some((p) => p.id === id)
          const base: Project = exists
            ? (s.projects.find((p) => p.id === id) as Project)
            : {
                id,
                name: '',
                code: '',
                description: '',
                color: 'navy',
                status: 'active',
                deadline: null,
                tags: [],
                createdAt: nowISO(),
                updatedAt: nowISO(),
              }
          const next: Project = { ...base, ...input, id, updatedAt: nowISO() }
          const projects = exists ? s.projects.map((p) => (p.id === id ? next : p)) : [...s.projects, next]
          return mutate(s, exists ? '更新项目' : '新建项目', { projects })
        })
        toast(input.id ? '项目已更新' : '项目已创建', 'success')
        return id
      },

      deleteProject: (id) => {
        set((s) =>
          mutate(s, '删除项目', {
            projects: s.projects.filter((p) => p.id !== id),
            projectStages: s.projectStages.filter((stage) => stage.projectId !== id),
            tasks: s.tasks.map((t) => (t.projectId === id ? { ...t, projectId: null, stageId: null } : t)),
            reminders: s.reminders.map((r) => (r.projectId === id ? { ...r, projectId: null } : r)),
          }),
        )
        toast('项目已删除，关联任务已移出该项目', 'warning')
      },

      moveProject: (sourceId, targetId, placement) => {
        const { projects } = get()
        const sourceIndex = projects.findIndex((project) => project.id === sourceId)
        const targetIndex = projects.findIndex((project) => project.id === targetId)
        if (sourceIndex < 0 || targetIndex < 0 || sourceId === targetId) return

        const next = [...projects]
        const [source] = next.splice(sourceIndex, 1)
        const remainingTargetIndex = next.findIndex((project) => project.id === targetId)
        const insertAt = placement === 'before' ? remainingTargetIndex : remainingTargetIndex + 1
        next.splice(insertAt, 0, source)

        if (next.every((project, index) => project.id === projects[index]?.id)) return
        set((s) => mutate(s, '调整项目顺序', { projects: next }))
        toast('项目顺序已更新', 'success')
      },

      moveProjectStage: (sourceId, targetId, placement) => {
        const { projectStages } = get()
        const source = projectStages.find((stage) => stage.id === sourceId)
        const target = projectStages.find((stage) => stage.id === targetId)
        if (!source || !target || sourceId === targetId || source.projectId !== target.projectId) return

        const sameProject = projectStages
          .filter((stage) => stage.projectId === source.projectId)
          .sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt))
        const fromIndex = sameProject.findIndex((stage) => stage.id === sourceId)
        if (fromIndex < 0) return

        const reordered = [...sameProject]
        const [moved] = reordered.splice(fromIndex, 1)
        const toIndex = reordered.findIndex((stage) => stage.id === targetId)
        if (toIndex < 0) return
        const insertAt = placement === 'before' ? toIndex : toIndex + 1
        reordered.splice(insertAt, 0, moved)

        if (reordered.every((stage, idx) => stage.id === sameProject[idx]?.id)) return

        const orderById = new Map(reordered.map((stage, idx) => [stage.id, idx]))
        const now = nowISO()
        const next = projectStages.map((stage) =>
          orderById.has(stage.id) ? { ...stage, order: orderById.get(stage.id)!, updatedAt: now } : stage,
        )
        set((s) => mutate(s, '调整子项目顺序', { projectStages: next }))
        toast('子项目顺序已更新', 'success')
      },

      createProjectStage: (input) => {
        const id = uid('stage')
        const now = nowISO()
        set((s) => {
          const existingCount = s.projectStages.filter((st) => st.projectId === input.projectId).length
          const stage: ProjectStage = {
            id,
            projectId: input.projectId,
            title: input.title.trim() || '未命名进展',
            startDate: input.startDate,
            endDate: input.endDate,
            description: input.description?.trim() ?? '',
            order: existingCount,
            createdAt: now,
            updatedAt: now,
          }
          return mutate(s, '新建子项目', { projectStages: [...s.projectStages, stage] })
        })
        toast('子项目已创建', 'success')
        return id
      },

      updateProjectStage: (id, patch) => {
        set((s) =>
          mutate(s, '更新子项目', {
            projectStages: s.projectStages.map((stage) =>
              stage.id === id ? { ...stage, ...patch, updatedAt: nowISO() } : stage,
            ),
          }),
        )
        toast('子项目已更新', 'success')
      },

      deleteProjectStage: (id) => {
        set((s) =>
          mutate(s, '删除子项目', {
            projectStages: s.projectStages.filter((stage) => stage.id !== id),
            tasks: s.tasks.map((t) => (t.stageId === id ? { ...t, stageId: null } : t)),
          }),
        )
        toast('子项目已删除，关联任务保留在项目下', 'warning')
      },

      /* ---------------- 任务 ---------------- */
      createTask: (draft) => {
        const id = uid('task')
        const repeatDates =
          draft.repeat && draft.repeat.frequency !== 'none'
            ? occurrenceDates(draft.repeat, draft.scheduledDate ?? '', draft.dueDate ?? null)
            : []
        set((s) => {
          const task: Task = {
            id,
            title: draft.title.trim() || '未命名任务',
            description: draft.description ?? '',
            projectId: draft.projectId ?? null,
            stageId: draft.stageId ?? null,
            priority: draft.priority ?? 'medium',
            status: draft.status ?? 'todo',
            dueDate: draft.dueDate ?? null,
            scheduledDate: draft.scheduledDate ?? null,
            slot: draft.slot ?? 'morning',
            startTime: draft.startTime ?? null,
            endTime: draft.endTime ?? null,
            estimatedMinutes: draft.estimatedMinutes ?? 0,
            actualMinutes: draft.actualMinutes ?? 0,
            subtasks: draft.subtasks ?? [],
            linkedRefs: draft.linkedRefs ?? [],
            resourceIds: draft.resourceIds ?? [],
            learningItemId: draft.learningItemId ?? null,
            repeat: draft.repeat ?? null,
            completedAt: null,
            order: s.tasks.filter((t) => t.scheduledDate === (draft.scheduledDate ?? null)).length,
            createdAt: nowISO(),
            updatedAt: nowISO(),
          }
          // 设置了重复：直接把区间内的所有日子都铺成独立任务，日历上立刻能看到全部
          const instances: Task[] =
            repeatDates.length > 1
              ? repeatDates.map((date, index) => ({
                  ...task,
                  id: index === 0 ? id : uid('task'),
                  scheduledDate: date,
                  status: index === 0 ? task.status : 'todo',
                  completedAt: null,
                  repeat: null,
                  order: s.tasks.filter((t) => t.scheduledDate === date).length + (index === 0 ? 0 : 1),
                  createdAt: nowISO(),
                  updatedAt: nowISO(),
                }))
              : [task]
          return mutate(s, '新建任务', { tasks: [...s.tasks, ...instances] })
        })
        toast(
          repeatDates.length > 1 ? `已创建 ${repeatDates.length} 个重复任务，日历上都能看到了` : '任务已创建',
          'success',
        )
        return id
      },

      updateTask: (id, patch) =>
        set((s) =>
          mutate(s, '更新任务', {
            tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch, updatedAt: nowISO() } : t)),
          }),
        ),

      deleteTask: (id) => {
        const litDate = dailyLiteratureDateFromId(id)
        set((s) => {
          const removedFocus = s.taskFocusSessions.filter((session) => session.taskId === id)
          const checkIns = { ...s.checkIns }
          for (const session of removedFocus) {
            const day = checkIns[session.date]
            if (!day) continue
            checkIns[session.date] = {
              ...day,
              focusMinutes: Math.max(0, day.focusMinutes - Math.max(1, Math.round(session.durationSeconds / 60))),
              updatedAt: nowISO(),
            }
          }
          if (litDate) {
            const day = checkIns[litDate]
            if (day && day.completedTaskIds.includes(id)) {
              checkIns[litDate] = {
                ...day,
                completedTaskIds: day.completedTaskIds.filter((tid) => tid !== id),
                updatedAt: nowISO(),
              }
            }
            const exists = s.tasks.some((t) => t.id === id)
            const nextTasks = exists
              ? s.tasks.map((t) =>
                  t.id === id ? { ...t, status: 'skipped' as const, completedAt: null, updatedAt: nowISO() } : t,
                )
              : [...s.tasks, { ...createDailyLiteratureTask(litDate), status: 'skipped' as const }]
            return mutate(s, '删除任务', {
              tasks: nextTasks,
              checkIns,
              taskFocusSessions: s.taskFocusSessions.filter((session) => session.taskId !== id),
              taskFocusTimer: removeTimerForTask(s.taskFocusTimer, id),
            })
          }
          return mutate(s, '删除任务', {
            tasks: s.tasks.filter((t) => t.id !== id),
            learningItems: s.learningItems.map((li) => (li.taskId === id ? { ...li, taskId: null } : li)),
            checkIns,
            taskFocusSessions: s.taskFocusSessions.filter((session) => session.taskId !== id),
            taskFocusTimer: removeTimerForTask(s.taskFocusTimer, id),
          })
        })
        toast('任务已删除', 'warning')
      },

      pruneExpiredUnassignedTasks: () => {
        const TTL_MS = 3 * 24 * 60 * 60 * 1000
        const nowMs = Date.now()
        const state = get()
        const projectIds = new Set(state.projects.map((p) => p.id))
        const expiredIds = new Set<string>()

        for (const task of state.tasks) {
          if (isDailyLiteratureTask(task)) continue
          if (task.projectId && projectIds.has(task.projectId)) continue
          if (task.status !== 'done') continue
          const refIso = task.completedAt || task.updatedAt || task.scheduledDate || task.dueDate
          if (!refIso) continue
          const refMs = /^\d{4}-\d{2}-\d{2}$/.test(refIso)
            ? new Date(`${refIso}T00:00:00`).getTime()
            : Date.parse(refIso)
          if (Number.isFinite(refMs) && nowMs - refMs >= TTL_MS) {
            expiredIds.add(task.id)
          }
        }

        if (expiredIds.size === 0) return 0

        set((s) => {
          let nextTimer = s.taskFocusTimer
          for (const id of expiredIds) {
            nextTimer = removeTimerForTask(nextTimer, id)
          }
          return {
            tasks: s.tasks.filter((t) => !expiredIds.has(t.id)),
            learningItems: s.learningItems.map((li) =>
              li.taskId && expiredIds.has(li.taskId) ? { ...li, taskId: null } : li,
            ),
            taskFocusTimer: nextTimer,
          }
        })
        return expiredIds.size
      },

      setTaskStatus: (id, status) => {
        if (status === 'done') {
          if (isTaskFocusing(get().taskFocusTimer, id)) get().toggleTaskFocus(id)
        }
        const state = get()
        let target = state.tasks.find((t) => t.id === id)
        let materialized: Task | null = null
        if (!target) {
          const litDate = dailyLiteratureDateFromId(id)
          if (!litDate) return
          materialized = createDailyLiteratureTask(litDate)
          target = materialized
        }
        const doneDate = status === 'done' ? todayISO() : null
        set((s) => {
          const baseTasks = materialized && !s.tasks.some((t) => t.id === id) ? [...s.tasks, materialized] : s.tasks
          let tasks = baseTasks.map((t) =>
            t.id === id
              ? {
                  ...t,
                  status,
                  completedAt: doneDate ? t.completedAt ?? nowISO() : null,
                  updatedAt: nowISO(),
                }
              : t,
          )

          // 任务完成 → 自动记录到当日打卡历史
          const checkIns = { ...s.checkIns }
          const recordDate = doneDate ?? (toLocalDate(target!.completedAt) || target!.scheduledDate || null)
          if (recordDate) {
            const day = ensureCheckIn(checkIns, recordDate)
            const ids = new Set(day.completedTaskIds)
            if (status === 'done') ids.add(id)
            else ids.delete(id)
            checkIns[recordDate] = { ...day, completedTaskIds: [...ids], updatedAt: nowISO() }
          }

          return mutate(s, status === 'done' ? '完成任务' : '更新任务状态', { tasks, checkIns })
        })
        if (status === 'done') toast('已完成打卡 ✔', 'success')
      },

      toggleTaskDone: (id) => {
        const task = get().tasks.find((t) => t.id === id)
        if (!task) {
          if (dailyLiteratureDateFromId(id)) {
            get().setTaskStatus(id, 'done')
          }
          return
        }
        get().setTaskStatus(id, task.status === 'done' ? 'todo' : 'done')
      },

      moveTask: (id, date, slot) => {
        if (isDailyLiteratureTask(id)) return
        set((s) =>
          mutate(s, '调整任务时段', {
            tasks: s.tasks.map((t) =>
              t.id === id
                ? {
                    ...t,
                    scheduledDate: date,
                    dueDate: null,
                    slot,
                    order: s.tasks.filter((x) => x.scheduledDate === date && x.slot === slot).length,
                    updatedAt: nowISO(),
                  }
                : t,
            ),
          }),
        )
      },

      toggleSubtask: (taskId, subtaskId) =>
        set((s) =>
          mutate(s, '更新子任务', {
            tasks: s.tasks.map((t) =>
              t.id === taskId
                ? {
                    ...t,
                    subtasks: t.subtasks.map((st) => (st.id === subtaskId ? { ...st, done: !st.done } : st)),
                    updatedAt: nowISO(),
                  }
                : t,
            ),
          }),
        ),

      addSubtask: (taskId, title) =>
        set((s) =>
          mutate(s, '新增子任务', {
            tasks: s.tasks.map((t) =>
              t.id === taskId
                ? {
                    ...t,
                    subtasks: [...t.subtasks, { id: uid('st'), title, done: false }],
                    updatedAt: nowISO(),
                  }
                : t,
            ),
          }),
        ),

      updateSubtask: (taskId, subtaskId, patch) =>
        set((s) =>
          mutate(s, '更新子任务', {
            tasks: s.tasks.map((t) =>
              t.id === taskId
                ? {
                    ...t,
                    subtasks: t.subtasks.map((st) => (st.id === subtaskId ? { ...st, ...patch } : st)),
                    updatedAt: nowISO(),
                  }
                : t,
            ),
          }),
        ),

      removeSubtask: (taskId, subtaskId) =>
        set((s) =>
          mutate(s, '删除子任务', {
            tasks: s.tasks.map((t) =>
              t.id === taskId
                ? { ...t, subtasks: t.subtasks.filter((st) => st.id !== subtaskId), updatedAt: nowISO() }
                : t,
            ),
          }),
        ),

      /* ---------------- 时段与打卡 ---------------- */
      setSessionStatus: (date, slot, status) => {
        set((s) => {
          const key = sessionKey(date, slot)
          const current = s.sessions[key] ?? emptySession(date, slot)
          const next: TaskSession = {
            ...current,
            status,
            checkedInAt: status === 'done' ? nowISO() : status === 'idle' ? null : current.checkedInAt,
            updatedAt: nowISO(),
          }
          return mutate(s, '时段打卡', { sessions: { ...s.sessions, [key]: next } })
        })
        const label = { idle: '未开始', active: '进行中', done: '已完成', skipped: '跳过' }[status]
        toast(`${date} · ${SLOT_LABEL[slot]}时段已标记为「${label}」`, 'success')
      },

      setSessionNote: (date, slot, note) =>
        set((s) => {
          const key = sessionKey(date, slot)
          const current = s.sessions[key] ?? emptySession(date, slot)
          return { sessions: { ...s.sessions, [key]: { ...current, note, updatedAt: nowISO() } } }
        }),

      quickCheckIn: (type, date = todayISO()) => {
        const label: Record<CheckInType, string> = {
          work_start: '上工',
          work_end: '下工',
          leave: '请假',
          sick: '病假',
        }
        set((s) => {
          const checkIns = { ...s.checkIns }
          const day = ensureCheckIn(checkIns, date)
          // 上工 / 下工 每天只记一次，重复点击直接忽略
          const duplicated =
            (type === 'work_start' || type === 'work_end') && day.attendance.some((a) => a.type === type)
          if (duplicated) return {}
          checkIns[date] = {
            ...day,
            attendance: [...day.attendance, { id: uid('att'), type, at: nowISO(), note: '' }],
            updatedAt: nowISO(),
          }
          return mutate(s, `打卡：${label[type]}`, { checkIns })
        })
        const day = get().checkIns[date]
        if (day?.attendance.some((a) => a.type === type)) toast(`已记录「${label[type]}」打卡`, 'success')
      },

      removeAttendance: (date, entryId) =>
        set((s) => {
          const checkIns = { ...s.checkIns }
          const day = ensureCheckIn(checkIns, date)
          checkIns[date] = { ...day, attendance: day.attendance.filter((a) => a.id !== entryId), updatedAt: nowISO() }
          return mutate(s, '删除打卡记录', { checkIns })
        }),

      setDayNote: (date, note) =>
        set((s) => {
          const checkIns = { ...s.checkIns }
          const day = ensureCheckIn(checkIns, date)
          checkIns[date] = { ...day, note, updatedAt: nowISO() }
          return { checkIns }
        }),

      addFocusMinutes: (date, minutes) =>
        set((s) => {
          const checkIns = { ...s.checkIns }
          const day = ensureCheckIn(checkIns, date)
          checkIns[date] = { ...day, focusMinutes: day.focusMinutes + minutes, updatedAt: nowISO() }
          return { checkIns }
        }),

      /* ---------------- 番茄钟 ---------------- */
      setPomodoro: (patch) => set((s) => ({ pomodoro: { ...s.pomodoro, ...patch } })),

      startPomodoro: () =>
        set((s) => ({
          pomodoro: { ...s.pomodoro, status: 'running', lastTickAt: nowISO(), startedAt: s.pomodoro.startedAt ?? nowISO() },
        })),

      pausePomodoro: () => set((s) => ({ pomodoro: { ...s.pomodoro, status: 'paused', lastTickAt: null } })),

      switchPomodoroMode: () =>
        set((s) => {
          const mode = s.pomodoro.mode === 'focus' ? 'break' : 'focus'
          const minutes = mode === 'focus' ? s.settings.pomodoroFocusMinutes : s.settings.pomodoroBreakMinutes
          return {
            pomodoro: { ...s.pomodoro, mode, remainingSeconds: minutes * 60, status: 'paused', lastTickAt: null },
          }
        }),

      clearPomodoro: () =>
        set((s) => ({
          pomodoro: {
            ...s.pomodoro,
            status: 'idle',
            remainingSeconds: s.settings.pomodoroFocusMinutes * 60,
            mode: 'focus',
            roundsCompleted: 0,
            startedAt: null,
            lastTickAt: null,
          },
        })),

      tickPomodoro: () => {
        const { pomodoro, finishPomodoroRound } = get()
        if (pomodoro.status !== 'running') return
        const now = Date.now()
        const last = pomodoro.lastTickAt ? new Date(pomodoro.lastTickAt).getTime() : now
        const elapsed = Math.max(0, Math.round((now - last) / 1000))
        if (elapsed <= 0) return
        const remaining = pomodoro.remainingSeconds - elapsed
        if (remaining <= 0) {
          set({ pomodoro: { ...pomodoro, remainingSeconds: 0, status: 'paused', lastTickAt: null } })
          finishPomodoroRound('finished')
          return
        }
        set({ pomodoro: { ...pomodoro, remainingSeconds: remaining, lastTickAt: nowISO() } })
      },

      finishPomodoroRound: (status = 'finished') => {
        const s = get()
        const { pomodoro } = s
        const planned =
          pomodoro.mode === 'focus' ? s.settings.pomodoroFocusMinutes : s.settings.pomodoroBreakMinutes
        const focusMinutes = pomodoro.mode === 'focus' ? planned : 0
        const date = todayISO()

        const session: PomodoroSession = {
          id: uid('pomo'),
          mode: pomodoro.mode,
          taskId: pomodoro.taskId,
          category: pomodoro.category,
          startedAt: pomodoro.startedAt ?? nowISO(),
          endedAt: nowISO(),
          focusMinutes,
          date,
          status,
        }

        const checkIns = { ...s.checkIns }
        if (focusMinutes > 0) {
          const day = ensureCheckIn(checkIns, date)
          checkIns[date] = { ...day, focusMinutes: day.focusMinutes + focusMinutes, updatedAt: nowISO() }
        }

        const tasks = pomodoro.taskId
          ? s.tasks.map((t) =>
              t.id === pomodoro.taskId ? { ...t, actualMinutes: t.actualMinutes + focusMinutes, updatedAt: nowISO() } : t,
            )
          : s.tasks

        const nextMode: PomodoroRuntime['mode'] = focusMinutes > 0 ? 'break' : 'focus'
        const nextMinutes = nextMode === 'focus' ? s.settings.pomodoroFocusMinutes : s.settings.pomodoroBreakMinutes
        // 专注结束后自动开始休息，休息结束后等待用户手动开始下一轮
        const autoStart = focusMinutes > 0

        set((state) =>
          mutate(state, focusMinutes > 0 ? '完成专注番茄钟' : '完成休息番茄钟', {
            pomodoroSessions: [...state.pomodoroSessions, session],
            checkIns,
            tasks,
            pomodoro: {
              ...state.pomodoro,
              mode: nextMode,
              status: autoStart ? 'running' : 'idle',
              remainingSeconds: nextMinutes * 60,
              roundsCompleted: focusMinutes > 0 ? state.pomodoro.roundsCompleted + 1 : state.pomodoro.roundsCompleted,
              startedAt: autoStart ? nowISO() : null,
              lastTickAt: autoStart ? nowISO() : null,
            },
          }),
        )

        toast(
          focusMinutes > 0 ? `已完成一轮专注 ${focusMinutes} 分钟，去休息一下吧` : '休息结束，可以开始下一轮专注',
          'success',
        )
      },

      toggleTaskFocus: (taskId) => {
        const state = get()
        let task = state.tasks.find((item) => item.id === taskId)
        let materialized: Task | null = null
        if (!task) {
          const litDate = dailyLiteratureDateFromId(taskId)
          if (!litDate) return
          materialized = createDailyLiteratureTask(litDate)
          task = materialized
        }

        const activeMap: Record<string, { taskId: string; date: string; startedAt: string }> = {}
        for (const entry of getActiveTaskTimers(state.taskFocusTimer)) {
          activeMap[entry.taskId] = entry
        }

        const nowDate = todayISO()
        const nowTime = nowISO()
        const nowMs = Date.now()
        const runningEntry = activeMap[taskId]

        // 该任务正在计时 -> 仅停止该任务，不影响其他同时计时的任务
        if (runningEntry) {
          const startedMs = new Date(runningEntry.startedAt).getTime()
          const durationSeconds = Number.isFinite(startedMs)
            ? Math.max(1, Math.min(24 * 60 * 60, Math.floor((nowMs - startedMs) / 1000)))
            : 1
          const session: TaskFocusSession = {
            id: uid('focus'),
            taskId: task.id,
            taskTitle: task.title,
            projectId: task.projectId,
            date: runningEntry.date || nowDate,
            startedAt: runningEntry.startedAt,
            endedAt: nowTime,
            durationSeconds,
          }
          const taskFocusSessions = [...state.taskFocusSessions, session]
          const focusMinutes = Math.max(1, Math.round(durationSeconds / 60))
          const tasks = state.tasks.map((item) =>
            item.id === task.id ? { ...item, actualMinutes: item.actualMinutes + focusMinutes, updatedAt: nowTime } : item,
          )
          const day = ensureCheckIn(state.checkIns, session.date)
          const checkIns = {
            ...state.checkIns,
            [session.date]: {
              ...day,
              focusMinutes: day.focusMinutes + focusMinutes,
              updatedAt: nowTime,
            },
          }
          delete activeMap[taskId]
          const nextTimer = buildTaskFocusTimerFromMap(activeMap)
          set((s) =>
            mutate(s, '结束任务专注', {
              taskFocusSessions,
              tasks,
              checkIns,
              taskFocusTimer: nextTimer,
            }),
          )
          toast(`已结束专注：${task.title}`, 'success')
          return
        }

        // 未在计时 -> 新增该任务的独立计时器，保留其他正在计时的任务
        activeMap[taskId] = {
          taskId,
          date: nowDate,
          startedAt: nowTime,
        }
        const nextTimer = buildTaskFocusTimerFromMap(activeMap)
        set((s) =>
          mutate(s, '开始任务专注', {
            ...(materialized && !s.tasks.some((item) => item.id === taskId)
              ? { tasks: [...s.tasks, materialized] }
              : {}),
            taskFocusTimer: nextTimer,
          }),
        )
        toast(`开始专注：${task.title}`, 'info')
      },

      deleteTaskFocus: (taskId) => {
        const state = get()
        const task = state.tasks.find((item) => item.id === taskId)
        if (!task) return
        const removed = state.taskFocusSessions.filter((session) => session.taskId === taskId)
        if (removed.length === 0 && !isTaskFocusing(state.taskFocusTimer, taskId)) {
          toast('该任务还没有专注记录', 'warning')
          return
        }

        const removedMinutes = removed.reduce(
          (sum, session) => sum + Math.max(1, Math.round(session.durationSeconds / 60)),
          0,
        )
        const checkIns = { ...state.checkIns }
        for (const session of removed) {
          const day = checkIns[session.date]
          if (!day) continue
          checkIns[session.date] = {
            ...day,
            focusMinutes: Math.max(
              0,
              day.focusMinutes - Math.max(1, Math.round(session.durationSeconds / 60)),
            ),
            updatedAt: nowISO(),
          }
        }

        set((s) =>
          mutate(s, '清空任务专注记录', {
            taskFocusSessions: s.taskFocusSessions.filter((session) => session.taskId !== taskId),
            taskFocusTimer: removeTimerForTask(s.taskFocusTimer, taskId),
            checkIns,
            tasks: s.tasks.map((item) =>
              item.id === taskId
                ? { ...item, actualMinutes: Math.max(0, item.actualMinutes - removedMinutes), updatedAt: nowISO() }
                : item,
            ),
          }),
        )
        toast(`已清空「${task.title}」的专注记录`, 'warning')
      },

      /* ---------------- 学习规划 ---------------- */
      createPlanFromDirections: (direction) => {
        const planId = uid('plan')
        const { plan, items } = buildPlanFromDirections(planId, direction)
        set((s) =>
          mutate(s, '生成学习路线', {
            plans: [...s.plans, plan],
            learningItems: [...s.learningItems, ...items],
          }),
        )
        toast(`已根据「${direction}」生成 ${items.length} 条学习路线`, 'success')
      },

      createPlan: (input) => {
        const id = uid('plan')
        set((s) =>
          mutate(s, '新建学习计划', {
            plans: [
              ...s.plans,
              {
                id,
                title: input.title,
                direction: input.direction,
                description: input.description ?? '',
                startDate: todayISO(),
                targetDate: input.targetDate ?? addDays(todayISO(), 90),
                createdAt: nowISO(),
                updatedAt: nowISO(),
              },
            ],
          }),
        )
        toast('学习计划已创建', 'success')
        return id
      },

      updatePlan: (id, patch) =>
        set((s) =>
          mutate(s, '更新学习计划', {
            plans: s.plans.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: nowISO() } : p)),
          }),
        ),

      deletePlan: (id) => {
        set((s) =>
          mutate(s, '删除学习计划', {
            plans: s.plans.filter((p) => p.id !== id),
            learningItems: s.learningItems.filter((i) => i.planId !== id),
          }),
        )
        toast('学习计划及其条目已删除', 'warning')
      },

      createLearningItem: (planId, input) =>
        set((s) =>
          mutate(s, '新增学习条目', {
            learningItems: [
              ...s.learningItems,
              {
                id: uid('li'),
                planId,
                stage: input.stage ?? '基础',
                title: input.title,
                description: input.description ?? '',
                status: 'todo',
                estimatedHours: input.estimatedHours ?? 6,
                targetDate: input.targetDate ?? null,
                completedAt: null,
                taskId: null,
                url: input.url ?? '',
                order: s.learningItems.filter((i) => i.planId === planId).length,
                createdAt: nowISO(),
                updatedAt: nowISO(),
              },
            ],
          }),
        ),

      updateLearningItem: (id, patch) =>
        set((s) =>
          mutate(s, '更新学习条目', {
            learningItems: s.learningItems.map((i) => (i.id === id ? { ...i, ...patch, updatedAt: nowISO() } : i)),
          }),
        ),

      deleteLearningItem: (id) =>
        set((s) => mutate(s, '删除学习条目', { learningItems: s.learningItems.filter((i) => i.id !== id) })),

      setLearningStatus: (id, status) => {
        set((s) =>
          mutate(s, '更新学习进度', {
            learningItems: s.learningItems.map((i) =>
              i.id === id
                ? { ...i, status, completedAt: status === 'done' ? i.completedAt ?? nowISO() : null, updatedAt: nowISO() }
                : i,
            ),
          }),
        )
        if (status === 'done') toast('学习条目已完成 🎉', 'success')
      },

      scheduleLearningItem: (id, date, slot) => {
        const item = get().learningItems.find((i) => i.id === id)
        if (!item) return
        let taskId = ''
        set((s) => {
          taskId = uid('task')
          const day = ensureCheckIn(s.checkIns, date)
          const task: Task = {
            id: taskId,
            title: `学习：${item.title}`,
            description: item.description,
            projectId: null,
            priority: 'medium',
            status: 'todo',
            dueDate: date,
            scheduledDate: date,
            slot,
            estimatedMinutes: Math.min(180, Math.max(30, item.estimatedHours * 60)),
            actualMinutes: 0,
            subtasks: [],
            linkedRefs: ['学习规划'],
            resourceIds: [],
            learningItemId: item.id,
            repeat: null,
            completedAt: null,
            order: s.tasks.filter((t) => t.scheduledDate === date && t.slot === slot).length,
            createdAt: nowISO(),
            updatedAt: nowISO(),
          }
          return mutate(s, '学习条目排入日历', {
            tasks: [...s.tasks, task],
            learningItems: s.learningItems.map((i) => (i.id === id ? { ...i, taskId, status: 'learning' as LearningStatus, updatedAt: nowISO() } : i)),
            checkIns: { ...s.checkIns, [date]: day },
          })
        })
        toast('已加入日历，并标记为学习中', 'success')
      },

      /* ---------------- 网站资源 ---------------- */
      createResource: (input) => {
        set((s) =>
          mutate(s, '新增网站资源', {
            resources: [
              {
                id: uid('res'),
                name: input.name,
                url: input.url,
                category: input.category,
                note: input.note ?? '',
                favorite: false,
                builtin: false,
                createdAt: nowISO(),
                updatedAt: nowISO(),
              },
              ...s.resources,
            ],
          }),
        )
        toast('资源已添加', 'success')
      },

      updateResource: (id, patch) =>
        set((s) =>
          mutate(s, '更新网站资源', {
            resources: s.resources.map((r) => (r.id === id ? { ...r, ...patch, updatedAt: nowISO() } : r)),
          }),
        ),

      deleteResource: (id) => {
        set((s) => mutate(s, '删除网站资源', { resources: s.resources.filter((r) => r.id !== id) }))
        toast('资源已删除', 'warning')
      },

      toggleResourceFavorite: (id) =>
        set((s) =>
          mutate(s, '更新资源收藏', {
            resources: s.resources.map((r) => (r.id === id ? { ...r, favorite: !r.favorite, updatedAt: nowISO() } : r)),
          }),
        ),

      moveResource: (sourceId, targetId, placement) => {
        const { resources } = get()
        const sourceIndex = resources.findIndex((resource) => resource.id === sourceId)
        const targetIndex = resources.findIndex((resource) => resource.id === targetId)
        if (sourceIndex < 0 || targetIndex < 0 || sourceId === targetId) return

        const next = [...resources]
        const [source] = next.splice(sourceIndex, 1)
        const remainingTargetIndex = next.findIndex((resource) => resource.id === targetId)
        const insertAt = placement === 'before' ? remainingTargetIndex : remainingTargetIndex + 1
        next.splice(insertAt, 0, source)

        if (next.every((resource, index) => resource.id === resources[index]?.id)) return
        set((s) => mutate(s, '调整网站资源顺序', { resources: next }))
        toast('资源顺序已更新', 'success')
      },

      /* ---------------- 提醒 ---------------- */
      createReminder: (draft) => {
        const now = nowISO()
        const mode = draft.mode ?? 'scheduled'
        set((s) =>
          mutate(s, '新建提醒通知', {
            reminders: [
              ...s.reminders,
              {
                id: uid('rem'),
                title: draft.title,
                type: draft.type ?? 'research',
                mode,
                date: draft.date,
                time: draft.time ?? null,
                intervalMinutes: mode === 'interval' ? Math.max(1, draft.intervalMinutes ?? 60) : null,
                enabled: draft.enabled ?? true,
                lastNotifiedAt: null,
                projectId: draft.projectId ?? null,
                note: draft.note ?? '',
                done: false,
                createdAt: now,
                updatedAt: now,
              },
            ],
          }),
        )
        toast('提醒通知已创建', 'success')
      },

      updateReminder: (id, patch) =>
        set((s) =>
          mutate(s, '更新提醒通知', {
            reminders: s.reminders.map((r) => {
              if (r.id !== id) return r
              const scheduleChanged =
                patch.mode !== undefined ||
                patch.date !== undefined ||
                patch.time !== undefined ||
                patch.intervalMinutes !== undefined
              return {
                ...r,
                ...patch,
                lastNotifiedAt: scheduleChanged ? null : (patch.lastNotifiedAt ?? r.lastNotifiedAt ?? null),
                updatedAt: nowISO(),
              }
            }),
          }),
        ),

      deleteReminder: (id) => {
        set((s) => mutate(s, '删除提醒通知', { reminders: s.reminders.filter((r) => r.id !== id) }))
        toast('提醒通知已删除', 'warning')
      },

      toggleReminderDone: (id) =>
        set((s) =>
          mutate(s, '更新提醒状态', {
            reminders: s.reminders.map((r) => (r.id === id ? { ...r, done: !r.done, updatedAt: nowISO() } : r)),
          }),
        ),

      toggleReminderEnabled: (id) =>
        set((s) =>
          mutate(s, '切换循环提醒开关', {
            reminders: s.reminders.map((r) => {
              if (r.id !== id) return r
              const nextEnabled = r.enabled === false
              return {
                ...r,
                enabled: nextEnabled,
                lastNotifiedAt: nextEnabled ? nowISO() : r.lastNotifiedAt,
                updatedAt: nowISO(),
              }
            }),
          }),
        ),

      markReminderNotified: (id, at) =>
        set((s) => ({
          reminders: s.reminders.map((r) => (r.id === id ? { ...r, lastNotifiedAt: at ?? nowISO() } : r)),
        })),

      /* ---------------- 画布文件夹与画布 ---------------- */
      createNotebook: (name) => {
        const id = uid('nb')
        const finalName = name?.trim() || `新文件夹 ${get().notebooks.length + 1}`
        set((s) =>
          mutate(s, '新建文件夹', {
            notebooks: [
              ...s.notebooks,
              {
                id,
                name: finalName,
                createdAt: nowISO(),
                updatedAt: nowISO(),
              },
            ],
          }),
        )
        renameCanvasFolderOnDisk(id, finalName)
        toast('文件夹已创建', 'success')
        return id
      },

      renameNotebook: (id, name) => {
        const nextName = name.trim()
        set((s) =>
          mutate(s, '重命名文件夹', {
            notebooks: s.notebooks.map((nb) =>
              nb.id === id ? { ...nb, name: nextName || nb.name, updatedAt: nowISO() } : nb,
            ),
          }),
        )
        if (nextName) renameCanvasFolderOnDisk(id, nextName)
      },

      deleteNotebook: (id) => {
        const targetFolder = get().notebooks.find((nb) => nb.id === id)
        const removedNotes = get().notes.filter((note) => note.notebookId === id)
        const count = removedNotes.length
        rememberDeletedNoteBodies(removedNotes)
        set((s) =>
          mutate(s, '删除文件夹', {
            notebooks: s.notebooks.filter((nb) => nb.id !== id),
            notes: s.notes.filter((note) => note.notebookId !== id),
          }),
        )
        void deleteNoteBodies(removedNotes.map((note) => note.id)).catch(() => {
          toast('旧画布内容清理失败，请稍后重试', 'warning')
        })
        deleteCanvasFolderOnDisk(id, targetFolder?.name)
        toast(`文件夹已删除${count > 0 ? `（连带 ${count} 个画布）` : ''}`, 'warning')
      },

      createNote: (notebookId, title, initialContentHtml) => {
        const id = uid('note')
        const now = nowISO()
        const body = initialContentHtml ?? '<p><br></p>'
        const created: Note = {
          id,
          notebookId,
          title: title?.trim() || '未命名画布',
          contentHtml: body,
          lineHeight: 1.5,
          createdAt: now,
          updatedAt: now,
        }
        set((s) =>
          mutate(s, '新建画布', {
            notes: [...s.notes, created],
            notebooks: s.notebooks.map((nb) => (nb.id === notebookId ? { ...nb, updatedAt: now } : nb)),
          }),
        )
        void saveNoteBody(id, body).catch(() => {
          toast('新画布内容暂时无法保存', 'danger')
        })
        syncCanvasFileToDisk(created, get().notebooks)
        return id
      },

      updateNote: (id, patch) => {
        set((s) =>
          mutate(s, '更新画布', {
            notes: s.notes.map((note) => (note.id === id ? { ...note, ...patch, updatedAt: nowISO() } : note)),
          }),
        )
        const updated = get().notes.find((note) => note.id === id)
        if (updated) syncCanvasFileToDisk(updated, get().notebooks)
      },

      setNoteContent: (id, contentHtml) => {
        set((s) => ({
          notes: s.notes.map((note) => (note.id === id ? { ...note, contentHtml, updatedAt: nowISO() } : note)),
        }))
        void saveNoteBody(id, contentHtml).catch(() => {
          toast('画布内容保存到 IndexedDB 失败，请先导出数据备份', 'danger')
        })
        const updated = get().notes.find((note) => note.id === id)
        if (updated) syncCanvasFileToDisk(updated, get().notebooks)
        return true
      },

      deleteNote: (id) => {
        const removed = get().notes.find((note) => note.id === id)
        if (removed) rememberDeletedNoteBodies([removed])
        set((s) => mutate(s, '删除画布', { notes: s.notes.filter((note) => note.id !== id) }))
        void deleteNoteBodies([id]).catch(() => {
          toast('旧画布内容清理失败，请稍后重试', 'warning')
        })
        deleteCanvasFileFromDisk(id)
        toast('画布已删除', 'warning')
      },

      /* ---------------- 长期规划（学习规划页） ---------------- */
      addPlanGoal: (scope, period, text) => {
        const id = uid('goal')
        const value = text.trim()
        if (!value) return id
        set((s) =>
          mutate(s, '新增长期目标', {
            planGoals: [
              ...s.planGoals,
              {
                id,
                scope,
                period,
                text: value,
                done: false,
                createdAt: nowISO(),
                updatedAt: nowISO(),
              },
            ],
          }),
        )
        return id
      },

      updatePlanGoal: (id, patch) =>
        set((s) =>
          mutate(s, '更新长期目标', {
            planGoals: s.planGoals.map((goal) =>
              goal.id === id ? { ...goal, ...patch, updatedAt: nowISO() } : goal,
            ),
          }),
        ),

      deletePlanGoal: (id) =>
        set((s) => mutate(s, '删除长期目标', { planGoals: s.planGoals.filter((goal) => goal.id !== id) })),

      togglePlanGoal: (id) =>
        set((s) =>
          mutate(s, '勾选长期目标', {
            planGoals: s.planGoals.map((goal) =>
              goal.id === id ? { ...goal, done: !goal.done, updatedAt: nowISO() } : goal,
            ),
          }),
        ),

      /* ---------------- 周总结 ---------------- */
      setWeeklySummary: (weekStart, content) =>
        set((s) => ({
          weeklySummaries: {
            ...s.weeklySummaries,
            [weekStart]: content,
          },
        })),

      setMonthlyProjectNote: (monthKey, content) =>
        set((s) => ({
          monthlyProjectNotes: {
            ...s.monthlyProjectNotes,
            [monthKey]: content,
          },
        })),

      /* ---------------- 数据设置 ---------------- */
      importData: (data) => {
        const importedNotes = data.notes ?? []
        const previousNotes = get().notes
        rememberDeletedNoteBodies(previousNotes)
        set((s) =>
          mutate(s, '导入数据', {
            settings: { ...s.settings, ...data.settings, updatedAt: nowISO() },
            projects: data.projects ?? [],
            projectStages: data.projectStages ?? [],
            tasks: data.tasks ?? [],
            sessions: data.sessions ?? {},
            checkIns: data.checkIns ?? {},
            plans: data.plans ?? [],
            learningItems: data.learningItems ?? [],
            resources: data.resources?.length ? data.resources : s.resources,
            pomodoroSessions: data.pomodoroSessions ?? [],
            pomodoro: { ...s.pomodoro, ...(data.pomodoro ?? {}), status: 'idle' },
            taskFocusSessions: data.taskFocusSessions ?? [],
            taskFocusTimer: {
              ...s.taskFocusTimer,
              ...(data.taskFocusTimer ?? {}),
              status: 'idle',
              taskId: null,
              date: null,
              startedAt: null,
            },
            reminders: data.reminders ?? [],
            notebooks: data.notebooks ?? [],
            notes: importedNotes,
            planGoals: data.planGoals ?? [],
            weeklySummaries: data.weeklySummaries ?? {},
            monthlyProjectNotes: data.monthlyProjectNotes ?? {},
          }),
        )
        saveNoteBodiesFromNotes(importedNotes)
        syncAllCanvasesToDisk(data.notebooks ?? [], importedNotes)
        const importedIds = new Set(importedNotes.map((note) => note.id))
        void deleteNoteBodies(previousNotes.filter((note) => !importedIds.has(note.id)).map((note) => note.id)).catch(
          () => toast('旧笔记正文清理失败，请稍后重试', 'warning'),
        )
        document.documentElement.classList.toggle('dark', get().settings.theme === 'dark')
        toast('数据导入成功', 'success')
      },

      applyCloudSnapshot: (data) => {
        const normalized = normalizePersisted(data)
        const importedNotes = normalized.notes
        set({
          ...normalized,
          noteBodiesHydrated: true,
        })
        void clearNoteBodies()
          .catch(() => undefined)
          .finally(() => {
            saveNoteBodiesFromNotes(importedNotes)
            syncAllCanvasesToDisk(normalized.notebooks, importedNotes)
          })
        document.documentElement.classList.toggle('dark', normalized.settings.theme === 'dark')
        document.documentElement.dataset.accent = normalized.settings.accent
      },

      resetAll: () => {
        const fresh = createInitialData()
        const previousNotes = get().notes
        rememberDeletedNoteBodies(previousNotes)
        set((s) => mutate(s, '恢复示例数据', { ...fresh }))
        saveNoteBodiesFromNotes(fresh.notes)
        const freshIds = new Set(fresh.notes.map((note) => note.id))
        void deleteNoteBodies(previousNotes.filter((note) => !freshIds.has(note.id)).map((note) => note.id)).catch(
          () => toast('旧笔记正文清理失败，请稍后重试', 'warning'),
        )
        toast('已恢复为初始示例数据', 'warning')
      },

      clearAll: () => {
        const fresh = createInitialData()
        rememberDeletedNoteBodies(get().notes)
        // 保留用户设置与预置资源，清空所有记录类数据
        set((s) =>
          mutate(s, '清空本地数据', {
            projects: [],
            projectStages: [],
            tasks: [],
            sessions: {},
            checkIns: {},
            plans: [],
            learningItems: [],
            resources: fresh.resources,
            pomodoroSessions: [],
            pomodoro: fresh.pomodoro,
            taskFocusSessions: [],
            taskFocusTimer: fresh.taskFocusTimer,
            reminders: [],
            notebooks: [],
            notes: [],
            planGoals: [],
            weeklySummaries: {},
            monthlyProjectNotes: {},
          }),
        )
        void clearNoteBodies().catch(() => {
          toast('旧笔记正文清理失败，请稍后重试', 'warning')
        })
        toast('本地数据已清空', 'danger')
      },

      undo: () => {
        const { undoStack } = get()
        const [entry, ...rest] = undoStack
        if (!entry) {
          toast('没有可撤销的操作', 'warning')
          return
        }
        const currentNotes = new Map(get().notes.map((note) => [note.id, note.contentHtml]))
        const restoredNotes = entry.data.notes.map((note) => ({
          ...note,
          contentHtml:
            note.contentHtml ||
            deletedNoteBodies.get(note.id) ||
            currentNotes.get(note.id) ||
            '',
        }))
        set({ ...entry.data, notes: restoredNotes, undoStack: rest })
        saveNoteBodiesFromNotes(restoredNotes)
        syncAllCanvasesToDisk(entry.data.notebooks, restoredNotes)
        document.documentElement.classList.toggle('dark', entry.data.settings.theme === 'dark')
        toast(`已撤销：${entry.label}`, 'info')
      },
    }),
    {
      name: STORAGE_KEY,
      version: 5,
      // 存储层通过 PersistenceAdapter 转发，便于未来替换为 Supabase / SQLite / IndexedDB
      storage: createJSONStorage(() => ({
        getItem: () => persistenceAdapter.load(),
        setItem: (_name: string, value: string) => persistenceAdapter.save(value),
        removeItem: () => persistenceAdapter.clear(),
      })),
      partialize: (s) => snapshot(s, false) as unknown as WorkspaceState,
      // 老版本数据（v1）或字段缺失时，补齐到当前 schema
      migrate: (persisted) =>
        (() => {
          return normalizePersisted(persisted) as unknown as WorkspaceState
        })(),
      // 注意：zustand 在没有本地数据时也会调用 merge，此时必须原样保留初始数据，
      // 否则首次打开会得到一个空工作台。
      // 同时 localStorage 不存笔记正文（正文在 IndexedDB），跨窗口 rehydrate 时必须保留内存中已加载的正文！
      merge: (persisted, current) => {
        if (!persisted || typeof persisted !== 'object' || Object.keys(persisted).length === 0) return current
        const normalized = normalizePersisted(persisted)
        const currentBodies = new Map(current.notes.map((note) => [note.id, note.contentHtml]))
        const notes = normalized.notes.map((note) => ({
          ...note,
          contentHtml: note.contentHtml || currentBodies.get(note.id) || '',
        }))
        return { ...current, ...normalized, notes }
      },
      onRehydrateStorage: () => (state) => {
        if (!state) return
        // 刷新后不自动继续计时，避免后台无声运行
        if (state.pomodoro?.status === 'running') {
          useWorkspaceStore.setState({ pomodoro: { ...state.pomodoro, status: 'paused', lastTickAt: null } })
        }
        useWorkspaceStore.setState({ hydrated: true })
        useWorkspaceStore.getState().pruneExpiredUnassignedTasks()
        void hydrateNoteBodies(true)
      },
    },
  ),
)

/**
 * 资源分类的完整列表：用户维护的分类 + 已有资源实际用到的分类（导入数据时可能出现后者），
 * 去重后保持稳定顺序，保证「删除分类」在界面上语义明确。
 *
 * 注意：返回值每次都是新数组，不要直接传给 useWorkspaceStore()（会触发无限重渲染），
 * 组件里请用 useMemo 包一层，或直接使用 lib/utils 里的 mergeResourceCategories。
 */
export function selectResourceCategories(state: WorkspaceState): string[] {
  return mergeResourceCategories(state.settings.resourceCategories, state.resources)
}
