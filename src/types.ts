/**
 * 领域数据模型（单一事实来源）
 * ---------------------------------------------------------------
 * 所有持久化实体都在这里定义，UI 与数据层都只依赖这些类型。
 * 任务与日期/时段的关联关系：Task.scheduledDate + Task.slot 决定它出现在
 * 日历的哪一天、哪个时段；TaskSession 只保存该时段的「打卡状态」，
 * 不重复保存任务 id，避免两份数据不同步。
 */

/** 优先级 */
export type Priority = 'low' | 'medium' | 'high'

/** 排期时段：全天 / 上午 / 下午 / 晚上 */
export type SlotId = 'allday' | 'morning' | 'afternoon' | 'evening'

/** 任务状态（列表 / 看板 / 打卡共用） */
export type TaskStatus = 'todo' | 'in_progress' | 'done' | 'skipped'

/** 时段打卡状态：未开始 / 进行中 / 已完成 / 跳过 */
export type SessionStatus = 'idle' | 'active' | 'done' | 'skipped'

/** 学习条目状态 */
export type LearningStatus = 'todo' | 'learning' | 'done'

/** 学习阶段 */
export type LearningStage = '基础' | '方法' | '工具' | '写作'

/** 考勤打卡类型 */
export type CheckInType = 'work_start' | 'work_end' | 'leave' | 'sick'

/** 重复规则 */
export type RepeatFrequency = 'none' | 'daily' | 'weekly' | 'custom' | 'dates'

/** 项目状态 */
export type ProjectStatus = 'active' | 'paused' | 'archived'

/**
 * 提醒类型：学习（红）/ 科研（紫）/ 活动（蓝）/ 运动（黄）
 * 旧版本的 submission / meeting / experiment / milestone / custom 会在
 * 数据迁移时映射到这几类（见 store/workspace.ts 的 normalizePersisted）。
 */
export type ReminderType = 'study' | 'research' | 'activity' | 'sport'

/** 番茄钟模式 */
export type PomodoroMode = 'focus' | 'break'

export type ThemeMode = 'light' | 'dark'

/** 强调色主题：按钮、选中导航、进度条等会跟着变 */
export type AccentTheme =
  | 'navy'
  | 'indigo'
  | 'violet'
  | 'fuchsia'
  | 'pink'
  | 'rose'
  | 'crimson'
  | 'orange'
  | 'gold'
  | 'lime'
  | 'emerald'
  | 'teal'
  | 'cyan'
  | 'sky'

/** 用户设置 */
export interface UserSettings {
  userName: string
  theme: ThemeMode
  /** 强调色（可选配色方案） */
  accent: AccentTheme
  /** 番茄钟专注时长（分钟） */
  pomodoroFocusMinutes: number
  /** 番茄钟休息时长（分钟） */
  pomodoroBreakMinutes: number
  /** 每日目标任务数 */
  dailyTaskGoal: number
  /** 每日目标专注时长（分钟） */
  dailyFocusGoalMinutes: number
  /** 打卡提醒开关 */
  checkInReminderEnabled: boolean
  /** 打卡提醒时间 HH:mm */
  checkInReminderTime: string
  /** 研究方向标签 */
  researchDirections: string[]
  /** 网站资源的分类（可自行增删） */
  resourceCategories: string[]
  updatedAt: string
}

/** 子任务 */
export interface Subtask {
  id: string
  title: string
  done: boolean
}

/** 重复任务规则 */
export interface RepeatRule {
  frequency: RepeatFrequency
  /** 自定义间隔天数 */
  intervalDays?: number
  /** 每周重复的星期（0=周日 … 6=周六） */
  daysOfWeek?: number[]
  /** 指定日期重复（frequency === 'dates' 时使用） */
  dates?: string[]
  /** 结束日期（可选） */
  until?: string | null
}

/** 任务 */
export interface Task {
  id: string
  title: string
  description: string
  projectId: string | null
  /** 所属项目进展 id（可选，属于某个项目下的阶段/子模块） */
  stageId?: string | null
  priority: Priority
  status: TaskStatus
  /** 截止日期 YYYY-MM-DD */
  dueDate: string | null
  /** 排期日期 YYYY-MM-DD（决定出现在日历哪一天） */
  scheduledDate: string | null
  /** 排期时段 */
  slot: SlotId
  /** 当天开始时间 HH:mm（可选） */
  startTime?: string | null
  /** 当天结束时间 HH:mm（可选） */
  endTime?: string | null
  estimatedMinutes: number
  actualMinutes: number
  subtasks: Subtask[]
  /** 关联文献 / 实验 / 数据标签 */
  linkedRefs: string[]
  /** 关联的网站资源 id */
  resourceIds: string[]
  /** 关联的学习条目 id */
  learningItemId: string | null
  repeat: RepeatRule | null
  completedAt: string | null
  /** 时段内排序权重 */
  order: number
  createdAt: string
  updatedAt: string
}

/** 时段记录（上午 / 下午 / 晚上）：保存该时段的打卡状态与备注 */
export interface TaskSession {
  /** `${date}::${slot}` */
  id: string
  date: string
  slot: SlotId
  status: SessionStatus
  checkedInAt: string | null
  note: string
  updatedAt: string
}

/** 考勤打卡条目 */
export interface AttendanceEntry {
  id: string
  type: CheckInType
  at: string
  note: string
}

/** 每日打卡汇总 */
export interface DailyCheckIn {
  /** YYYY-MM-DD */
  date: string
  attendance: AttendanceEntry[]
  /** 当天累计专注分钟（番茄钟自动累加） */
  focusMinutes: number
  /** 当天完成的任务 id（任务完成时自动写入，供历史记录使用） */
  completedTaskIds: string[]
  note: string
  updatedAt: string
}

/** 项目 */
export interface Project {
  id: string
  name: string
  /** 简称 / 代码，例如「EEG-Pilot」 */
  code: string
  description: string
  /** 颜色键，见 lib/utils.ts 的 PROJECT_COLORS */
  color: string
  status: ProjectStatus
  /** 开始日期 YYYY-MM-DD（可选） */
  startDate?: string | null
  /** 结束 / 截止日期 YYYY-MM-DD（可选） */
  deadline: string | null
  tags: string[]
  createdAt: string
  updatedAt: string
}

/** 项目进展（项目下的阶段/子模块，可设定起止日期，下面挂具体任务） */
export interface ProjectStage {
  id: string
  projectId: string
  title: string
  /** 开始日期 YYYY-MM-DD */
  startDate: string
  /** 结束日期 YYYY-MM-DD */
  endDate: string
  description: string
  order: number
  createdAt: string
  updatedAt: string
}

/** 学习计划（一条路线） */
export interface LearningPlan {
  id: string
  title: string
  /** 来源方向，例如「脑成像（fMRI / EEG / MEG / fNIRS）」 */
  direction: string
  description: string
  startDate: string
  targetDate: string | null
  createdAt: string
  updatedAt: string
}

/** 学习条目 */
export interface LearningItem {
  id: string
  planId: string
  stage: LearningStage
  title: string
  description: string
  status: LearningStatus
  estimatedHours: number
  /** 计划完成时间 YYYY-MM-DD */
  targetDate: string | null
  /** 完成时间 */
  completedAt: string | null
  /** 关联到日历任务 */
  taskId: string | null
  /** 参考链接 */
  url: string
  order: number
  createdAt: string
  updatedAt: string
}

/** 网站资源 */
export interface AcademicResource {
  id: string
  name: string
  url: string
  /** 分类名，来自 settings.resourceCategories */
  category: string
  note: string
  favorite: boolean
  /** 预置资源（不可删除） */
  builtin: boolean
  createdAt: string
  updatedAt: string
}

/** 番茄钟记录 */
export interface PomodoroSession {
  id: string
  mode: PomodoroMode
  taskId: string | null
  /** 使用分类，例如「科研 / 阅读 / 写作」 */
  category: string
  startedAt: string
  endedAt: string
  /** 本次专注分钟 */
  focusMinutes: number
  /** 关联日期 YYYY-MM-DD */
  date: string
  status: 'finished' | 'abandoned'
}

/** 番茄钟运行时状态 */
export interface PomodoroRuntime {
  mode: PomodoroMode
  status: 'idle' | 'running' | 'paused'
  remainingSeconds: number
  /** 本组已完成的专注轮数 */
  roundsCompleted: number
  taskId: string | null
  category: string
  startedAt: string | null
  /** 上一次计时时间戳（用于按真实时间差扣减，避免后台掉帧累积误差） */
  lastTickAt: string | null
}

/** 某个任务的一次专注记录 */
export interface TaskFocusSession {
  id: string
  taskId: string
  /** 任务/项目标题快照，任务删除后历史仍可读 */
  taskTitle: string
  projectId: string | null
  /** YYYY-MM-DD */
  date: string
  startedAt: string
  endedAt: string
  durationSeconds: number
}

/** 单个正在计时的任务条目 */
export interface ActiveTaskTimer {
  taskId: string
  date: string
  startedAt: string
}

/** 当前正在计时的任务（支持多个任务同时独立计时） */
export interface TaskFocusTimer {
  status: 'idle' | 'running'
  taskId: string | null
  date: string | null
  startedAt: string | null
  /** 所有正在同时计时的任务（key = taskId） */
  activeTimers?: Record<string, ActiveTaskTimer>
}

/** 提醒模式：定时日期提醒 / 循环间隔提醒 */
export type ReminderMode = 'scheduled' | 'interval'

/** 提醒 */
export interface Reminder {
  id: string
  title: string
  type: ReminderType
  /** 提醒模式（默认 scheduled） */
  mode?: ReminderMode
  /** YYYY-MM-DD（定时提醒使用） */
  date: string
  /** HH:mm（定时提醒使用） */
  time: string | null
  /** 循环提醒间隔（分钟），仅 mode === 'interval' 时有效 */
  intervalMinutes?: number | null
  /** 循环提醒是否启用（默认 true） */
  enabled?: boolean
  /** 上次触发桌面通知的时间戳（ISO） */
  lastNotifiedAt?: string | null
  projectId: string | null
  note: string
  done: boolean
  createdAt: string
  updatedAt: string
}

/** 笔记本 */
export interface Notebook {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

/** 笔记（正文保存为 HTML，图片以 data URL 内嵌，保证单文件/离线也能显示） */
export interface Note {
  id: string
  notebookId: string
  title: string
  contentHtml: string
  /** 行间距（1.0 / 1.5 / 2.0 / 2.5），按篇保存 */
  lineHeight: number
  createdAt: string
  updatedAt: string
}

/** 长期规划的维度：学期 / 月份 */
export type PlanScope = 'semester' | 'month' | 'year'

/**
 * 长期目标：只属于「学习规划」页面的宏观目标，
 * 不会进入任务管理、日历或任何打卡统计。
 */
export interface PlanGoal {
  id: string
  scope: PlanScope
  /** 学期 key（如「研一上」）或月份 key（如「2026-10」） */
  period: string
  text: string
  done: boolean
  createdAt: string
  updatedAt: string
}

/** 可持久化的完整工作台数据 */
export interface WorkspaceData {
  settings: UserSettings
  projects: Project[]
  /** 项目进展（阶段/子项目，带起止日期） */
  projectStages: ProjectStage[]
  tasks: Task[]
  /** key = `${date}::${slot}` */
  sessions: Record<string, TaskSession>
  /** key = YYYY-MM-DD */
  checkIns: Record<string, DailyCheckIn>
  plans: LearningPlan[]
  learningItems: LearningItem[]
  resources: AcademicResource[]
  pomodoroSessions: PomodoroSession[]
  pomodoro: PomodoroRuntime
  taskFocusSessions: TaskFocusSession[]
  taskFocusTimer: TaskFocusTimer
  reminders: Reminder[]
  notebooks: Notebook[]
  notes: Note[]
  /** 长期规划目标（不参与任务/日历） */
  planGoals: PlanGoal[]
  /** 每周总结文本（key = 该周周一 YYYY-MM-DD） */
  weeklySummaries: Record<string, string>
  /** 每月项目进展备注（key = YYYY-MM） */
  monthlyProjectNotes: Record<string, string>
}

/** 新建 / 更新任务时的入参（其余字段由 store 补全） */
export interface TaskDraft {
  title: string
  description?: string
  projectId?: string | null
  stageId?: string | null
  priority?: Priority
  status?: TaskStatus
  dueDate?: string | null
  scheduledDate?: string | null
  slot?: SlotId
  startTime?: string | null
  endTime?: string | null
  estimatedMinutes?: number
  actualMinutes?: number
  subtasks?: Subtask[]
  linkedRefs?: string[]
  resourceIds?: string[]
  learningItemId?: string | null
  repeat?: RepeatRule | null
}

/** 新建 / 更新提醒时的入参 */
export interface ReminderDraft {
  title: string
  type?: ReminderType
  mode?: ReminderMode
  date: string
  time?: string | null
  intervalMinutes?: number | null
  enabled?: boolean
  projectId?: string | null
  note?: string
}
