import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Flag,
  FolderKanban,
  Layers,
  NotebookPen,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { addMonths, diffDays, formatDateShort, todayISO, toLocalDate } from '../../lib/date'
import { cn, percent, resolveProjectColor } from '../../lib/utils'
import { useWorkspaceStore } from '../../store/workspace'
import { Badge, Button, Card, CardHeader, Dot, IconButton, Progress } from '../ui'

const UPCOMING_WINDOW_DAYS = 14

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-')
  return `${y}年${Number(m)}月`
}

export function MonthlyProjectProgressPanel() {
  const projects = useWorkspaceStore((s) => s.projects)
  const projectStages = useWorkspaceStore((s) => s.projectStages)
  const tasks = useWorkspaceStore((s) => s.tasks)
  const toggleTaskDone = useWorkspaceStore((s) => s.toggleTaskDone)
  const monthlyProjectNotes = useWorkspaceStore((s) => s.monthlyProjectNotes)
  const setMonthlyProjectNote = useWorkspaceStore((s) => s.setMonthlyProjectNote)

  const today = todayISO()
  const currentMonthKey = today.slice(0, 7)
  const [monthCursor, setMonthCursor] = useState(() => `${currentMonthKey}-01`)

  const monthKey = monthCursor.slice(0, 7)
  const isCurrentMonth = monthKey === currentMonthKey
  const noteText = monthlyProjectNotes[monthKey] ?? ''

  const activeProjects = useMemo(
    () => projects.filter((p) => p.status !== 'archived'),
    [projects],
  )

  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects])

  /** 各项目总体进度 + 本月完成数 */
  const projectProgressList = useMemo(() => {
    return activeProjects.map((project) => {
      const pTasks = tasks.filter((t) => t.projectId === project.id && t.status !== 'skipped')
      const done = pTasks.filter((t) => t.status === 'done').length
      const monthDone = pTasks.filter(
        (t) => t.status === 'done' && (toLocalDate(t.completedAt) || t.scheduledDate || '').startsWith(monthKey),
      ).length
      const rate = percent(done, pTasks.length)
      const palette = resolveProjectColor(project.color)
      return { project, total: pTasks.length, done, monthDone, rate, palette }
    })
  }, [activeProjects, tasks, monthKey])

  /** 即将截止（或本月截止）的子项目 */
  const upcomingStages = useMemo(() => {
    return projectStages
      .filter((stage) => {
        if (!stage.endDate) return false
        const project = projectMap.get(stage.projectId)
        if (!project || project.status === 'archived') return false
        const stageTasks = tasks.filter((t) => t.stageId === stage.id && t.status !== 'skipped')
        const allDone = stageTasks.length > 0 && stageTasks.every((t) => t.status === 'done')
        if (allDone) return false
        if (isCurrentMonth) {
          const remain = diffDays(stage.endDate, today)
          return stage.endDate.startsWith(monthKey) || remain <= UPCOMING_WINDOW_DAYS
        }
        return stage.endDate.startsWith(monthKey)
      })
      .map((stage) => {
        const project = projectMap.get(stage.projectId)
        const palette = resolveProjectColor(project?.color)
        const stageTasks = tasks.filter((t) => t.stageId === stage.id && t.status !== 'skipped')
        const done = stageTasks.filter((t) => t.status === 'done').length
        const remain = diffDays(stage.endDate, today)
        return { stage, project, palette, done, total: stageTasks.length, remain }
      })
      .sort((a, b) => a.stage.endDate.localeCompare(b.stage.endDate))
  }, [projectStages, projectMap, tasks, isCurrentMonth, monthKey, today])

  /** 即将截止（或本月截止）的任务（优先关注截止任务，未完成） */
  const upcomingTasks = useMemo(() => {
    return tasks
      .filter((task) => {
        if (task.status === 'done' || task.status === 'skipped') return false
        const deadline = task.dueDate
        if (!deadline) return false
        if (isCurrentMonth) {
          const remain = diffDays(deadline, today)
          return deadline.startsWith(monthKey) || remain <= UPCOMING_WINDOW_DAYS
        }
        return deadline.startsWith(monthKey)
      })
      .map((task) => {
        const project = task.projectId ? projectMap.get(task.projectId) : undefined
        const palette = resolveProjectColor(project?.color)
        const remain = diffDays(task.dueDate as string, today)
        return { task, project, palette, remain }
      })
      .sort((a, b) => (a.task.dueDate ?? '').localeCompare(b.task.dueDate ?? ''))
  }, [tasks, projectMap, isCurrentMonth, monthKey, today])

  const totalMonthDone = projectProgressList.reduce((sum, item) => sum + item.monthDone, 0)

  const formatCountdown = (remain: number) => {
    if (remain < 0) return `逾期${Math.abs(remain)}天`
    if (remain === 0) return '今天截止'
    return `剩 ${remain}天`
  }

  return (
    <Card>
      <CardHeader
        title={
          <div className="flex flex-wrap items-baseline gap-2.5">
            <span>项目进展</span>
            <span className="font-mono text-[14px] font-bold text-navy-800 dark:text-ink-100">
              {formatMonthLabel(monthKey)}
            </span>
            <Badge className="border-accent-200 bg-accent-50 font-mono text-[11px] font-semibold text-accent-700 dark:border-accent-400/50 dark:bg-accent-500/20 dark:text-accent-200">
              本月推进 +{totalMonthDone} 项
            </Badge>
          </div>
        }
        action={
          <div className="flex items-center gap-1.5">
            {!isCurrentMonth ? (
              <Button variant="ghost" size="xs" onClick={() => setMonthCursor(`${currentMonthKey}-01`)}>
                回到本月
              </Button>
            ) : null}
            <IconButton title="上个月" onClick={() => setMonthCursor((m) => addMonths(m, -1))}>
              <ChevronLeft size={16} />
            </IconButton>
            <IconButton title="下个月" onClick={() => setMonthCursor((m) => addMonths(m, 1))}>
              <ChevronRight size={16} />
            </IconButton>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* 左栏：各项目总体进度与本月完成统计 */}
        <div className="flex flex-col rounded-xl border border-navy-100 bg-navy-50/35 p-3.5 dark:border-ink-800 dark:bg-ink-900/45 lg:col-span-4">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-navy-700 dark:text-ink-100">
              <FolderKanban size={14} className="text-accent-600 dark:text-accent-300" />
              本月项目进度
            </span>
            <span className="font-mono text-[11px] text-navy-400 dark:text-ink-400">
              共 {projectProgressList.length} 个项目
            </span>
          </div>

          {projectProgressList.length === 0 ? (
            <div className="flex flex-1 items-center justify-center py-6 text-[12px] text-navy-400 dark:text-ink-400">
              暂无进行中的项目
            </div>
          ) : (
            <div className="max-h-[240px] space-y-2.5 overflow-y-auto pr-1">
              {projectProgressList.map(({ project, total, done, monthDone, rate, palette }) => (
                <div
                  key={project.id}
                  className="rounded-lg border border-navy-100/80 bg-white/85 px-2.5 py-2 dark:border-ink-800 dark:bg-ink-950/75"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Dot style={{ background: palette.hex }} />
                      <span className="truncate text-[12.5px] font-bold text-navy-800 dark:text-ink-50">
                        {project.name}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'shrink-0 font-mono text-[10.5px] font-semibold',
                        monthDone > 0
                          ? 'text-accent-600 dark:text-accent-300'
                          : 'text-navy-400 dark:text-ink-400',
                      )}
                    >
                      本月 +{monthDone}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Progress
                      value={rate}
                      className="h-1.5 flex-1"
                      barClassName={palette.barClass || undefined}
                      barStyle={palette.custom ? { background: palette.hex } : undefined}
                    />
                    <span className="w-[62px] shrink-0 text-right font-mono text-[10.5px] text-navy-500 dark:text-ink-300">
                      {done}/{total} ({rate}%)
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 中栏：即将截止的子项目 & 任务 */}
        <div className="flex flex-col gap-3 rounded-xl border border-navy-100 bg-navy-50/35 p-3.5 dark:border-ink-800 dark:bg-ink-900/45 lg:col-span-4">
          {/* 即将截止的子项目 */}
          <div className="min-h-0 flex-1">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-navy-700 dark:text-ink-100">
                <Layers size={14} className="text-rose-500 dark:text-rose-300" />
                快截止的子项目
              </span>
              <span className="font-mono text-[11px] text-navy-400 dark:text-ink-400">
                {upcomingStages.length} 项
              </span>
            </div>
            {upcomingStages.length === 0 ? (
              <p className="rounded-lg border border-dashed border-navy-200/80 py-2.5 text-center text-[11.5px] text-navy-400 dark:border-ink-700 dark:text-ink-400">
                近期暂无即将截止的子项目
              </p>
            ) : (
              <div className="max-h-[104px] space-y-1.5 overflow-y-auto pr-1">
                {upcomingStages.map(({ stage, project, palette, done, total, remain }) => {
                  const urgent = remain <= 3
                  return (
                    <div
                      key={stage.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-rose-200/70 bg-white/90 px-2.5 py-1.5 dark:border-rose-400/35 dark:bg-ink-950/75"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <Dot style={{ background: palette.hex }} />
                        <span className="truncate text-[12px] font-semibold text-navy-800 dark:text-ink-100">
                          {stage.title}
                        </span>
                        {project ? (
                          <span className="hidden shrink-0 text-[10.5px] text-navy-400 dark:text-ink-400 sm:inline">
                            · {project.code || project.name}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono text-[10.5px] text-navy-400 dark:text-ink-400">
                          {done}/{total}
                        </span>
                        <span
                          className={cn(
                            'rounded-full px-1.5 py-0.5 font-mono text-[10.5px] font-bold',
                            remain <= 0
                              ? 'bg-rose-600 text-white dark:bg-rose-500'
                              : urgent
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/30 dark:text-rose-200'
                                : 'bg-rose-50 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300',
                          )}
                        >
                          {formatDateShort(stage.endDate)} · {formatCountdown(remain)}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* 即将截止的任务 */}
          <div className="min-h-0 flex-1 border-t border-navy-100 pt-2.5 dark:border-ink-800">
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-navy-700 dark:text-ink-100">
                <Flag size={13} className="text-rose-500 dark:text-rose-300" />
                快截止的任务
              </span>
              <span className="font-mono text-[11px] text-navy-400 dark:text-ink-400">
                {upcomingTasks.length} 项
              </span>
            </div>
            {upcomingTasks.length === 0 ? (
              <p className="rounded-lg border border-dashed border-navy-200/80 py-2.5 text-center text-[11.5px] text-navy-400 dark:border-ink-700 dark:text-ink-400">
                近期暂无即将截止的任务
              </p>
            ) : (
              <div className="max-h-[104px] space-y-1.5 overflow-y-auto pr-1">
                {upcomingTasks.map(({ task, palette, remain }) => {
                  const urgent = remain <= 3
                  return (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-rose-300/80 bg-white/90 px-2.5 py-1.5 dark:border-rose-400/45 dark:bg-ink-950/75"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <button
                          type="button"
                          title="勾选完成"
                          onClick={() => toggleTaskDone(task.id)}
                          className="shrink-0 text-rose-400 transition-colors hover:text-accent-500 dark:text-rose-300"
                        >
                          {task.status === 'done' ? (
                            <CheckCircle2 size={13} className="text-accent-500" />
                          ) : (
                            <Circle size={13} />
                          )}
                        </button>
                        {task.projectId ? <Dot style={{ background: palette.hex }} /> : null}
                        <span className="truncate text-[12px] font-semibold text-navy-800 dark:text-ink-100">
                          {task.title}
                        </span>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10.5px] font-bold',
                          remain <= 0
                            ? 'bg-rose-600 text-white dark:bg-rose-500'
                            : urgent
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/30 dark:text-rose-200'
                              : 'bg-rose-50 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300',
                        )}
                      >
                        {formatDateShort(task.dueDate as string)} · {formatCountdown(remain)}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* 右栏：可编辑的本月项目进展记录区 */}
        <div className="flex flex-col rounded-xl border border-navy-100 bg-navy-50/35 p-3.5 dark:border-ink-800 dark:bg-ink-900/45 lg:col-span-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-navy-700 dark:text-ink-100">
              <NotebookPen size={14} className="text-accent-600 dark:text-accent-300" />
              本月进展编辑区
            </span>
            <span className="text-[11px] text-navy-400 dark:text-ink-400">自动保存至本地</span>
          </div>
          <textarea
            value={noteText}
            onChange={(event) => setMonthlyProjectNote(monthKey, event.target.value)}
            placeholder="写下本月各项目的核心推进、阶段成果、阻塞问题或下一步安排..."
            className="min-h-[215px] w-full flex-1 resize-y rounded-lg border border-navy-100 bg-white px-3 py-2.5 text-[13px] leading-relaxed text-navy-800 outline-none transition-colors placeholder:text-navy-300 focus:border-accent-400 dark:border-ink-800 dark:bg-ink-950 dark:text-ink-100 dark:placeholder:text-ink-500 dark:focus:border-accent-500"
          />
        </div>
      </div>
    </Card>
  )
}
